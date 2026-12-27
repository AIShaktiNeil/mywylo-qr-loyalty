import BusinessBoard from "@/components/business-board";

export const dynamic = "force-dynamic";

export default async function BoardPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return <BusinessBoard slug={slug} />;
}
