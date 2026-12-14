import { redirect } from '@/i18n/routing';

export default async function OwnerIndexPage({
  params
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  redirect({ href: '/owner/buses', locale });
}
