import ForgotPassword from '@/views/auth/ForgotPassword';

export default async function ForgotPasswordPage({ searchParams }: { searchParams: Promise<{ role?: string }> }) {
  const { role } = await searchParams;
  return <ForgotPassword initialRole={role === 'business' ? 'business' : 'talent'} />;
}
