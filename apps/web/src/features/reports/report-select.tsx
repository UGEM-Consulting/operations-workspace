'use client';
import { useRouter } from 'next/navigation';
import { Select } from '@/components/ui/field';

/** On a phone the tabs are a Report select (ReportsOverviewPhoneScreen); each option is a tab's address. */
export function ReportSelect({ value, options }: { value: string; options: { key: string; label: string; href: string }[] }) {
  const router = useRouter();
  return <Select id="report-tab" label="Report" width="full" value={value} onChange={event => router.push(options.find(option => option.key === event.target.value)?.href ?? '/reports')}
    options={options.map(option => ({ value: option.key, label: option.label }))} />;
}
