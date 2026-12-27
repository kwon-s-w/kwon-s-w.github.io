import {branches, resolveTopic} from "./topics";
import { themeFor } from "./themes";
import topics from "../topics.json";
import { getCollection } from "astro:content";

export async function getPublishedPosts() {
  const rows=branches(topics);
  const posts = await getCollection("blog", ({ data }) => !data.draft);
  return posts
    .sort((a, b) =>
      b.data.pubDate.getTime() - a.data.pubDate.getTime() || a.id.localeCompare(b.id)
    )
    .map((post) => {
      const row=resolveTopic(rows,post.data.topic??post.id.split("/").slice(0,-1).join("/"),post.data.category);
      const parent=topics.find(t=>t.id===row?.path.split("/")[0]);
      const trail=row?.names??[post.data.category];
      return {
        theme: themeFor(parent?.id || post.data.category, parent?.theme),
        group: trail[0], child:trail.slice(1).join(" / "),
        trail, order:row?rows.indexOf(row):rows.length,
        label: trail.join(" / "),
        post,
        href: `/blog/${post.id}/`,
        date: post.data.pubDate.toISOString().slice(0, 10),
      };
    });
}
