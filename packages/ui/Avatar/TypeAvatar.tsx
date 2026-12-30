"use client";

import type { AvatarProps } from "@mantine/core";
import type { ReactNode } from "react";
import { memo } from "react";

import { UnknownIcon } from "@jitaspace/eve-icons";

import { EveImageServerAvatar } from "./EveImageServerAvatar";

export type TypeAvatarProps = Omit<AvatarProps, "src"> & {
  typeId?: string | number;
  /**
   * Which image to show. The default `"icon"` exists for every type that has
   * an image; `"render"`, `"bp"` and `"bpc"` only for some, and one a type lacks
   * falls back to the placeholder.
   */
  variation?: string;
  /**
   * What to show when the type has no image to load. Defaults
   * to the unknown-item glyph; `null` shows nothing.
   */
  fallback?: ReactNode;
};

/** An inventory type's image, from our icon server. */
export const TypeAvatar = memo(
  ({
    typeId,
    variation = "icon",
    fallback,
    ...otherProps
  }: TypeAvatarProps) => {
    return (
      <EveImageServerAvatar
        category="types"
        id={typeId}
        variation={variation}
        size={otherProps.size}
        {...otherProps}
      >
        {/* FIXME: size should depend on props */}
        {fallback === undefined ? <UnknownIcon width={32} /> : fallback}
      </EveImageServerAvatar>
    );
  },
);
TypeAvatar.displayName = "TypeAvatar";
