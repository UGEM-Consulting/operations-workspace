import { addMark, appLanguage, button, groupLanguage, reportOr, say, sayEach, textLanguage, writeIn } from '../src/modules/updates/language';
import { pinTextFor, reportMessage, statusLine, type ReportState } from '../src/modules/updates/claim-bot';
import { hasAccidentSteps } from '../src/modules/updates/claim-intake';

// Section 66: the claims bot learns the driver's language from their own messages and writes in it. Fictional words only.
describe('reading a message’s language', () => {
 it.each([
  ['Rear bumper damage after backing at the yard', 'en'],
  ['/claim груз повредили на выгрузке, 2 паллеты раздавлены', 'ru'],
  ['/claim I-40та артыбыздан бирөө уруп кетти, бампер сынды', 'ky'],
  ['эшиктин бурчу майрылып калыптыр', 'ru'], // no Kyrgyz letters or listed words: Russian when unsure
  ['макул, азыр жөнөтөм', 'ky'],
  ['Груз повредили на выгрузке в Өзгөн', 'ru'], // a Kyrgyz place name in a Russian message
  ['жок, эмне болду экен', 'ky'], // common Kyrgyz words without its letters
  ['не знаю, что это', 'ru'],
  ['бар', null], // too short to count, and shared by both languages anyway
  ['ok', null], ['BOL', null], ['да, ок', null], ['TX 4KJ 221', null], // replies and codes that say nothing about the language
  ['Sam is at Тимур’s place today, all good', 'en'], // mostly Latin letters: one Cyrillic name doesn't make it Russian
  ['Жүк зақымдалды, қорап сынды', 'ru'], // Kazakh letters: never Kyrgyz
  ['Вантаж пошкоджено, їхав', 'ru'], // Ukrainian letters
  ['mashina slomalas', 'en'], // Russian in Latin letters reads as English
  ['/claim', null],
  ['#R-0031', null],
  ['1234 5678', null],
 ])('%s', (text, lang) => expect(textLanguage(text)).toBe(lang));

 it('uses Telegram’s app language only for ru, ky and en', () => {
  expect(appLanguage('ru')).toBe('ru');
  expect(appLanguage('en-US')).toBe('en');
  expect(appLanguage('kk')).toBeNull();
  expect(appLanguage(undefined)).toBeNull();
 });
});

describe('the group’s language', () => {
 it('is what most of the last 10 counted messages were, a tie going to the newest', () => {
  expect(groupLanguage('')).toBeNull();
  expect(groupLanguage('kkkrk')).toBe('ky');
  expect(groupLanguage('kr')).toBe('ru');
  let marks = '';
  for (let i = 0; i < 12; i++) marks = addMark(marks, 'ky');
  expect(marks).toHaveLength(10);
  marks = addMark(marks, 'ru'); // one Russian message from a Kyrgyz writer doesn't switch it
  expect(groupLanguage(marks)).toBe('ky');
 });
 it('is written in Russian for Kyrgyz until the bot’s Kyrgyz is checked, and in English with Russian while not known', () => {
  expect(writeIn('ky')).toBe('ru');
  expect(writeIn(null)).toBe('en+ru');
  expect(writeIn('en')).toBe('en');
 });
});

describe('the bot’s words', () => {
 const report = (patch: Partial<ReportState> = {}): ReportState => ({ id: '00000000-0000-4000-8000-000000000001', number: 41, how: 'COMMAND', status: 'WAITING', kind: null, kindClosedAt: null,
  firstStepsShown: false, receivedAt: null, claimNumber: null, photos: 2, pdfs: 0, ...patch });
 const settings = { askKind: true, showStatus: true, accidentSteps: 'If anyone is hurt, call 911 first.', photoLists: { CARGO: ['The damage, close up', 'The BOL'] },
  languageWords: { ru: { photoLists: { CARGO: ['Повреждение крупно', 'BOL'] } } } };

 it('asks what happened in Russian, with Russian buttons', () => {
  const message = reportMessage(report({ language: 'ru' }), settings);
  expect(message.text).toBe('<b>Сохранено как R-0041.</b> Что случилось?');
  expect(message.keyboard?.flat().map(key => key.text)).toEqual(['📦 Груз', '💥 Авария', '🔧 Наш грузовик', 'Другое']);
 });
 it('shows both languages, and both on each button, before the language is known', () => {
  const message = reportMessage(report({ language: 'en+ru' }), settings);
  expect(message.text).toBe('<b>Saved as R-0041.</b> What happened?\n<b>Сохранено как R-0041.</b> Что случилось?');
  expect(message.keyboard?.[0][0].text).toBe('📦 Cargo · Груз');
 });
 it('keeps English exactly as before section 66', () => {
  expect(reportMessage(report(), settings).text).toBe('<b>Saved as R-0041.</b> What happened?');
  expect(statusLine(report())).toBe('⏳ Waiting for the claims team · 2 photos');
 });
 it('lists the Russian photos, and English where the Russian box is empty', () => {
  const cargo = reportMessage(report({ language: 'ru', kind: 'CARGO' }), settings).text;
  expect(cargo).toContain('• Повреждение крупно');
  expect(cargo).toContain('⏳ Ждём · 2 фото');
  const accident = reportMessage(report({ language: 'ru', kind: 'AUTO_LIABILITY', firstStepsShown: true }), { ...settings, photoLists: { ...settings.photoLists, AUTO_LIABILITY: ['License plates'] } }).text;
  expect(accident).toContain('If anyone is hurt'); // no Russian first steps: English
  expect(accident).toContain('• License plates');
 });
 it('never repeats English as the Russian half', () => {
  const text = reportMessage(report({ language: 'en+ru', kind: 'OWN_EQUIPMENT' }), { ...settings, photoLists: { OWN_EQUIPMENT: ['The whole truck'] } }).text;
  expect(text.match(/The whole truck/g)).toHaveLength(1);
 });
 it('says “the report” in each language when a report number can’t be found', () => {
  expect(sayEach('ru', 'addedTo', reportOr(null))).toBe('Добавлено к отчёту.');
  expect(sayEach('en+ru', 'addedTo', reportOr(null))).toBe('Added to the report.\nДобавлено к отчёту.');
  expect(sayEach('en+ru', 'addTo', reportOr('R-0041'), ' · ')).toBe('Add to R-0041 · Добавить к R-0041');
 });
 it('shows Russian accident first steps even when the English box is empty', () => {
  const ruOnly = { accidentSteps: null, languageWords: { ru: { accidentSteps: 'Если кто-то пострадал, звоните 911.' } } };
  expect(hasAccidentSteps(ruOnly, 'ru')).toBe(true);
  expect(hasAccidentSteps(ruOnly, 'en+ru')).toBe(true);
  expect(hasAccidentSteps(ruOnly, 'en')).toBe(false); // an English report shows no Russian steps
  expect(hasAccidentSteps({ accidentSteps: null, languageWords: { ky: { accidentSteps: 'Биринчи 911ге чалыңыз.' } } }, 'ru')).toBe(false); // Kyrgyz shows nowhere until checked
  expect(hasAccidentSteps({ accidentSteps: ' ', languageWords: {} })).toBe(false);
  const text = reportMessage(report({ language: 'ru', kind: 'AUTO_LIABILITY', firstStepsShown: true }), { ...settings, ...ruOnly }).text;
  expect(text).toContain('Если кто-то пострадал, звоните 911.');
 });
 it('says the status in Russian', () => {
  expect(statusLine(report({ language: 'ru', status: 'CLAIMED', claimNumber: 12 }))).toBe('📁 Заведено дело C-0012');
  expect(say('ru', 'isClaim')).toBe('Это страховой случай?');
  expect(button('en+ru', 'newClaim')).toBe('New claim · Новый случай');
 });
 it('pins the how-to in the group’s language, English with Russian while not known', () => {
  const words = { pinText: 'Write /claim', languageWords: { ru: { pinText: 'Напишите /claim' } } };
  expect(pinTextFor(words, null)).toBe('Write /claim\n\nНапишите /claim');
  expect(pinTextFor(words, 'ru')).toBe('Напишите /claim');
  expect(pinTextFor(words, 'ky')).toBe('Напишите /claim'); // Kyrgyz not checked yet: Russian
  expect(pinTextFor({ pinText: 'Write /claim', languageWords: {} }, null)).toBe('Write /claim'); // empty Russian box: English only
 });
});
