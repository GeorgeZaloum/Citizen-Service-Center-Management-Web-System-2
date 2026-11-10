import Avatar, { type AvatarProps } from "@mui/material/Avatar";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

import { usePhoto } from "@/features/photos/hooks";
import { initials } from "@/lib/format";

interface UserAvatarProps extends Omit<AvatarProps, "src" | "children"> {
  user: { id: number; full_name: string; has_photo?: boolean };
  /** The signed-in user's own avatar (downloaded from auth/me/photo/). */
  isSelf?: boolean;
  size?: number;
}

/** The account's photo when it has one (downloaded with the session), otherwise its initials. */
export function UserAvatar({ user, isSelf = false, size = 40, sx, ...props }: UserAvatarProps) {
  const { t } = useTranslation("services");
  const photo = usePhoto(user.id, !!user.has_photo, isSelf);
  const [url, setUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!photo.data || !user.has_photo) {
      setUrl(null);
      return;
    }
    const objectUrl = URL.createObjectURL(photo.data);
    setUrl(objectUrl);
    return () => URL.revokeObjectURL(objectUrl);
  }, [photo.data, user.has_photo]);

  return (
    <Avatar
      src={url ?? undefined}
      alt={url ? t("photo.alt", { name: user.full_name }) : undefined}
      sx={[
        { width: size, height: size, bgcolor: "primary.main", fontSize: size * 0.36 },
        ...(Array.isArray(sx) ? sx : [sx]),
      ]}
      {...props}
    >
      {initials(user.full_name)}
    </Avatar>
  );
}
