import NextLink from "next/link";
import type { ComponentProps } from "react";

/** Loads a page when it is opened. Loading all of them ahead made about 60 extra requests on every visit. */
export default function Link(p: ComponentProps<typeof NextLink>) {
  return <NextLink prefetch={false} {...p} />;
}
