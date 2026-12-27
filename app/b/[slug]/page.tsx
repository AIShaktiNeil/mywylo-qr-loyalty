import CustomerPortal from "@/components/customer-portal";

export const dynamic = "force-dynamic";

export default async function BusinessPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return <CustomerPortal slug={slug} />;
}
