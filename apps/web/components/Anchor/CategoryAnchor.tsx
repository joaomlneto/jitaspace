"use client";

import type { AnchorProps } from "@mantine/core";
import type { LinkProps } from "next/link";
import { memo } from "react";
import { Anchor } from "@mantine/core";

import { HoverPrefetchLink } from "~/components/Link";
import { entityPath } from "~/lib/entityPath";

export type CategoryNameAnchorProps = AnchorProps &
  Omit<LinkProps, "href"> &
  Omit<React.HTMLProps<HTMLAnchorElement>, "ref" | "size" | "style"> & {
    categoryId?: string | number | null;
  };

export const CategoryAnchor = memo(
  ({ categoryId, children, ...otherProps }: CategoryNameAnchorProps) => {
    if (categoryId === null || categoryId === undefined) {
      return children;
    }

    return (
      <Anchor
        component={HoverPrefetchLink}
        href={entityPath("category", categoryId)}
        {...otherProps}
      >
        {children}
      </Anchor>
    );
  },
);
CategoryAnchor.displayName = "CategoryAnchor";
