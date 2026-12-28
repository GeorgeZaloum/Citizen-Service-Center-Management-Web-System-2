import UploadFileRounded from "@mui/icons-material/UploadFileOutlined";
import Button from "@mui/material/Button";
import { useRef } from "react";
import { useTranslation } from "react-i18next";

import type { IdentitySide } from "@/api/contracts";
import { useReplaceIdentityImage } from "@/features/photos/hooks";
import { errorMessage } from "@/lib/error-messages";
import { toast } from "@/lib/toast";
import { idImageProblem } from "@/lib/validators";

/** The citizen replaces one side of their own ID card image (JPG or PNG up to 5 MB, no review). */
export function ReplaceIdentityImageButton({ userId, side }: { userId: number; side: IdentitySide }) {
  const { t } = useTranslation("services");
  const { t: tu } = useTranslation("ui");
  const input = useRef<HTMLInputElement>(null);
  const replace = useReplaceIdentityImage(userId);

  const onFile = (file: File | undefined) => {
    if (input.current) input.current.value = "";
    if (!file) return;
    const problem = idImageProblem(file);
    if (problem === "type") return toast.error(t("photo.invalidType"));
    if (problem === "size") return toast.error(t("photo.tooLarge"));
    replace.mutate(
      { side, file },
      {
        onSuccess: () => toast.success(t("photo.idCardReplaced")),
        onError: (error) => toast.error(errorMessage(error)),
      },
    );
  };

  return (
    <>
      <Button
        size="small"
        startIcon={<UploadFileRounded />}
        disabled={replace.isPending}
        onClick={() => input.current?.click()}
        sx={{ mt: 1 }}
      >
        {t("photo.replaceIdCard", { side: tu(side === "FRONT" ? "image.front" : "image.back") })}
      </Button>
      <input
        ref={input}
        hidden
        type="file"
        accept="image/jpeg,image/png"
        onChange={(event) => onFile(event.target.files?.[0])}
      />
    </>
  );
}
