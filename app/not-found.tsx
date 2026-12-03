import Link from 'next/link';

export default function NotFound() {
  return (
    <section className="app-page app-screen py-6">
      <div className="app-card rounded-[32px] p-6">
        <h1 className="text-2xl font-semibold">Page not found</h1>
        <p className="mt-3">This page may have moved.</p>
        <Link href="/" className="app-button-secondary mt-5 inline-flex px-4 py-3">Go to Today</Link>
      </div>
    </section>
  );
}
