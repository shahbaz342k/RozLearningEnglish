import { Studio } from '@/components/studio';

export const dynamic = 'force-dynamic';

export default function HomePage() {
  const configured = Boolean(process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY);
  return <Studio configured={configured} />;
}
