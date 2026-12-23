import { themeFor } from "./themes";
import topics from "../topics.json";
import { getCollection } from "astro:content";

export async function getPublishedPosts() {
  const posts = await getCollection("blog", ({ data }) => !data.draft);
  return posts
    .sort((a, b) =>
      b.data.pubDate.getTime() - a.data.pubDate.getTime() || a.id.localeCompare(b.id)
    )
    .map((post) => {
      const [group, child] = post.data.topic?.split("/") ?? [];
      const parent = topics.find(t => t.id === group);
      const sub = parent?.children.find(c => c.id === child);
      return {
        theme: themeFor(group || post.data.category, parent?.theme),
        group: parent?.name ?? post.data.category,
        child: sub?.name ?? "",
        label: sub ? parent!.name + " / " + sub.name : post.data.category,
        post,
        href: `/blog/${post.id}/`,
        date: post.data.pubDate.toISOString().slice(0, 10),
      };
    });
}
