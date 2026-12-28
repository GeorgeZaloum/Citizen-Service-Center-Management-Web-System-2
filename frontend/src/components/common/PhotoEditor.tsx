import DeleteOutlineRounded from "@mui/icons-material/DeleteOutlineOutlined";
import PhotoCameraRounded from "@mui/icons-material/PhotoCameraOutlined";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import { useRef } from "react";
import { useTranslation } from "react-i18next";

import { usePhotoMutations } from "@/features/photos/hooks";
import { errorMessage } from "@/lib/error-messages";
import { toast } from "@/lib/toast";
import { idImageProblem } from "@/lib/validators";

import { UserAvatar } from "./UserAvatar";

/**
 * The optional photo of an employee or a department manager, with the buttons to add, change or
 * remove it. Shown to the account owner and to the manager who manages the account.
 */
export function PhotoEditor({
  user,
  isSelf,
  editable,
  size = 88,
}: {
  user: { id: number; full_name: string; has_photo?: boolean };
  isSelf: boolean;
  editable: boolean;
  size?: number;
}) {
  const { t } = useTranslation("services");
  const input = useRef<HTMLInputElement>(null);
  const { save, remove } = usePhotoMutations(user.id, isSelf);
  const busy = save.isPending || remove.isPending;

  const onFile = (file: File | undefined) => {
    if (input.current) input.current.value = "";
    if (!file) return;
    const problem = idImageProblem(file);
    if (problem === "type") return toast.error(t("photo.invalidType"));
    if (problem === "size") return toast.error(t("photo.tooLarge"));
    save.mutate(file, {
      onSuccess: () => toast.success(t("photo.saved")),
      onError: (error) => toast.error(errorMessage(error)),
    });
  };

  return (
    <Stack direction={{ xs: "column", sm: "row" }} spacing={2} alignItems={{ sm: "center" }}>
      <UserAvatar user={user} isSelf={isSelf} size={size} />
      {editable && (
        <Box>
          <Typography fontWeight={600}>{t("photo.title")}</Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
            {t("photo.hint")}
          </Typography>
          <Stack direction="row" spacing={1} sx={{ flexWrap: "wrap", rowGap: 1 }}>
            <Button
              size="small"
              variant="outlined"
              startIcon={<PhotoCameraRounded />}
              disabled={busy}
              onClick={() => input.current?.click()}
            >
              {t(user.has_photo ? "photo.change" : "photo.add")}
            </Button>
            {user.has_photo && (
              <Button
                size="small"
                color="error"
                startIcon={<DeleteOutlineRounded />}
                disabled={busy}
                onClick={() =>
                  remove.mutate(undefined, {
                    onSuccess: () => toast.success(t("photo.removed")),
                    onError: (error) => toast.error(errorMessage(error)),
                  })
                }
              >
                {t("photo.remove")}
              </Button>
            )}
          </Stack>
          <input
            ref={input}
            hidden
            type="file"
            accept="image/jpeg,image/png"
            onChange={(event) => onFile(event.target.files?.[0])}
          />
        </Box>
      )}
    </Stack>
  );
}
