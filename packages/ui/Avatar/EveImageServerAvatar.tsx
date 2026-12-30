"use client";

import type { AvatarProps } from "@mantine/core";
import { memo } from "react";
import { Avatar } from "@mantine/core";

import {
  esiImageSizeClamp,
  getAvatarSize,
  ICON_SERVER_URL,
} from "@jitaspace/utils";

import { sizes } from "./Avatar.styles";

export type EveImageServerAvatarProps = Omit<AvatarProps, "src"> & {
  category?: "alliances" | "corporations" | "characters" | "types";
  id?: string | number | null;
  variation?: string;
};

/**
 * An entity's image: portraits and logos from CCP's image server, items from
 * our icon server, which also covers SKINs and other types CCP's does not.
 */
export const EveImageServerAvatar = memo(
  ({
    category,
    id,
    variation,
    size,
    alt,
    imageProps,
    ...avatarProps
  }: EveImageServerAvatarProps) => {
    const avatarSize = getAvatarSize({
      size: size ?? "md",
      sizes,
    });

    const host =
      category === "types" ? ICON_SERVER_URL : "https://images.evetech.net";

    /**
     * Both servers serve powers of two, so ask for the avatar's pixel size
     * rounded up. A HiDPI screen needs more device pixels than that, which is
     * what the `2x` candidate below covers: `srcSet` lets the browser pick by
     * its own devicePixelRatio and fetch exactly one of them. Reading
     * `devicePixelRatio` in JS instead would either mismatch on hydration or
     * download the 1x image before upgrading it.
     */
    const urlFor = (path: string, scale: number) =>
      `${host}/${path}?size=${esiImageSizeClamp(avatarSize * scale)}`;

    /**
     * Without an id there is no image to address. Leaving `src` undefined lets
     * Mantine draw its own placeholder, which is what the id-less call sites
     * actually want — they use these avatars as decorative glyphs beside menu
     * items. Substituting entity id 1, as this used to, showed a real and
     * unrelated portrait there.
     */
    const path =
      id && category && variation
        ? `${category}/${id}/${variation}`
        : undefined;

    const [src, retina] = path
      ? [urlFor(path, 1), urlFor(path, 2)]
      : [undefined, undefined];

    return (
      <Avatar
        src={src}
        imageProps={{
          // Both candidates collapse to one URL once the clamp floors at 32 or
          // caps at 1024; there is then nothing for the browser to choose
          // between, so offer no srcSet at all.
          ...(retina && retina !== src
            ? { srcSet: `${src} 1x, ${retina} 2x` }
            : {}),
          ...imageProps,
        }}
        size={size}
        // Only describe an image that is actually being shown. Interpolating a
        // missing id produced alt text reading "characters undefined portrait".
        alt={alt ?? (path ? `${category} ${id} ${variation}` : undefined)}
        {...avatarProps}
      />
    );
  },
);
EveImageServerAvatar.displayName = "EveImageServerAvatar";
