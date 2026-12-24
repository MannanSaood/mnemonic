import { compileMDX } from "next-mdx-remote/rsc";
import Link from "next/link";
import type { ComponentProps } from "react";
import remarkGfm from "remark-gfm";
import { Depth, Lang } from "@/components/MdxBits";
import { Term } from "@/components/Term";
import { Playground } from "@/playgrounds/Playground";

/** Links to other lessons go through Link, which adds the site's base path. */
function Anchor({ href = "", ...rest }: ComponentProps<"a">) {
  return href.startsWith("/") ? <Link href={href} {...rest} /> : <a href={href} {...rest} />;
}

const components = { Depth, Lang, Term, Playground, a: Anchor };

/** Compile one section of topic prose. Runs at build time only. */
export async function renderMdx(source: string) {
  const { content } = await compileMDX({ source, components, options: { parseFrontmatter: false, mdxOptions: { remarkPlugins: [remarkGfm] } } });
  return content;
}
