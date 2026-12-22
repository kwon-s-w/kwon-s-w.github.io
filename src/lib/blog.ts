import { getCollection } from "astro:content";

export async function getPublishedPosts() {
  const posts = await getCollection("blog", ({ data }) => !data.draft);
  return posts
    .sort((a, b) =>
      b.data.pubDate.getTime() - a.data.pubDate.getTime() || a.id.localeCompare(b.id)
    )
    .map((post) => ({
      post,
      href: `/blog/${post.id}/`,
      date: post.data.pubDate.toISOString().slice(0, 10),
    }));
}
