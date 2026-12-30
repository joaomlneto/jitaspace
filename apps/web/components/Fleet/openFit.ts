import { openContextModal } from "@mantine/modals";

import type { FittingItemFlag } from "@jitaspace/hooks";

import type { SharedFit } from "~/lib/fleet/share";

/** Shows a fit in the in-game style fitting window. */
export const openFit = (fit: SharedFit) => {
  openContextModal({
    modal: "fitting",
    withCloseButton: false,
    size: "sm",
    padding: 0,
    innerProps: {
      name: fit.name,
      shipTypeId: fit.shipTypeId,
      items: fit.items.map((item) => ({
        ...item,
        flag: item.flag as FittingItemFlag,
      })),
    },
  });
};
