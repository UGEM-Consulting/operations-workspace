import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { chosenProblem, MB, receivedFrom, sizeLabel, timeLeft, videoType } from './video-files.ts';

describe('Add video (section 72)', () => {
  it('takes MP4 and MOV, by type or, when the browser gives none, by name', () => {
    assert.equal(videoType({ name: 'IMG_5210.MOV', type: 'video/quicktime' }), 'video/quicktime');
    assert.equal(videoType({ name: 'clip.mp4', type: 'video/mp4' }), 'video/mp4');
    assert.equal(videoType({ name: 'IMG_5210.MOV', type: '' }), 'video/quicktime');
    assert.equal(videoType({ name: 'clip.mp4', type: 'application/octet-stream' }), 'video/mp4');
    // .m4v isn't offered by the picker, and isn't taken by name either.
    assert.equal(videoType({ name: 'dash.m4v', type: '' }), null);
    assert.equal(videoType({ name: 'dashcam_0412.avi', type: 'video/x-msvideo' }), null);
    assert.equal(videoType({ name: 'clip.webm', type: '' }), null);
    // A wrong name never overrides a type the browser knows.
    assert.equal(videoType({ name: 'photo.mp4', type: 'image/jpeg' }), null);
  });
  it('says sizes as the dialog does', () => {
    assert.equal(sizeLabel(184 * MB), '184 MB');
    assert.equal(sizeLabel(4.24 * MB), '4.2 MB');
    assert.equal(sizeLabel(600 * 1024), '600 KB');
    assert.equal(sizeLabel(250 * MB), '250 MB');
  });
  it('reads how much storage has from the Range header', () => {
    assert.equal(receivedFrom(null), 0);
    assert.equal(receivedFrom('bytes=0-8388607'), 8 * MB);
    assert.equal(receivedFrom('nonsense'), 0);
  });
  it('words the time left, and nothing without a speed', () => {
    assert.equal(timeLeft(70 * MB, 0), '');
    assert.equal(timeLeft(70 * MB, 70 * MB / 41), 'about 40 seconds left');
    assert.equal(timeLeft(70 * MB, 70 * MB / 190), 'about 3 minutes left');
  });
  it('refuses the wrong type before the size, and a video over the limit', () => {
    assert.match(chosenProblem({ name: 'dashcam_0412.avi', type: 'video/x-msvideo', size: 38 * MB }, 250 * MB), /isn’t an MP4 or MOV/);
    assert.match(chosenProblem({ name: 'IMG_5333.MOV', type: 'video/quicktime', size: 612 * MB }, 250 * MB), /This video is 612 MB\. The limit is 250 MB\./);
    assert.equal(chosenProblem({ name: 'IMG_5210.MOV', type: 'video/quicktime', size: 184 * MB }, 250 * MB), '');
  });
});
