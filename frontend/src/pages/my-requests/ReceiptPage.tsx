import PrintRounded from "@mui/icons-material/PrintOutlined";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Card from "@mui/material/Card";
import CardContent from "@mui/material/CardContent";
import Divider from "@mui/material/Divider";
import Stack from "@mui/material/Stack";
import Table from "@mui/material/Table";
import TableBody from "@mui/material/TableBody";
import TableCell from "@mui/material/TableCell";
import TableHead from "@mui/material/TableHead";
import TableRow from "@mui/material/TableRow";
import Typography from "@mui/material/Typography";
import { useTranslation } from "react-i18next";
import { useParams } from "react-router-dom";

import { ErrorState } from "@/components/common/ErrorState";
import { InfoList } from "@/components/common/InfoList";
import { Logo } from "@/components/common/Logo";
import { PageHeader } from "@/components/common/PageHeader";
import { useCenterSettings } from "@/features/center-settings/hooks";
import { useMoney } from "@/features/my-requests/format";
import { useReceipt } from "@/features/payments/hooks";
import { formatDateTime, formatNumber } from "@/lib/format";
import { tx } from "@/lib/data-text";

import { PageLoader } from "./RequestParts";

/** FR-PAY-05: the electronic receipt, itemized from the service version of the request. */
export default function ReceiptPage() {
  const { t } = useTranslation("requests");
  const money = useMoney();
  const paymentId = Number(useParams().paymentId);
  const receipt = useReceipt(paymentId);
  const center = useCenterSettings();
  const crumbs = [{ label: t("nav.myRequests"), to: "/citizen/requests" }, { label: t("receipt.title") }];

  if (receipt.isError) {
    return (
      <>
        <PageHeader title={t("receipt.title")} breadcrumbs={crumbs} />
        <ErrorState error={receipt.error} onRetry={() => void receipt.refetch()} />
      </>
    );
  }
  if (!receipt.data) return <PageLoader />;
  const data = receipt.data;

  return (
    <>
      <Box sx={{ "@media print": { display: "none" } }}>
        <PageHeader
          title={t("receipt.title")}
          breadcrumbs={crumbs}
          actions={
            <Button variant="contained" startIcon={<PrintRounded />} onClick={() => window.print()}>
              {t("receipt.print")}
            </Button>
          }
        />
      </Box>
      <Card sx={{ maxWidth: 760, "@media print": { boxShadow: "none", border: 0 } }}>
        <CardContent sx={{ p: { xs: 2.5, md: 4 } }}>
          <Stack direction="row" justifyContent="space-between" alignItems="center" spacing={2}>
            <Box>
              <Typography variant="h5" component="h1">
                {t("receipt.title")}
              </Typography>
              <Typography color="text.secondary">{center.data?.name}</Typography>
            </Box>
            <Logo />
          </Stack>
          <Divider sx={{ my: 3 }} />
          <InfoList
            items={[
              { label: t("receipt.number"), value: <span dir="ltr">{data.receipt_number}</span> },
              { label: t("receipt.reference"), value: <span dir="ltr">{data.reference_number}</span> },
              { label: t("receipt.service"), value: tx(data, "service_name") },
              { label: t("receipt.department"), value: tx(data, "department_name") },
              { label: t("receipt.paidAt"), value: formatDateTime(data.paid_at) },
              { label: t("receipt.gateway"), value: <span dir="ltr">{data.gateway}</span> },
            ]}
          />
          <Table size="small" sx={{ mt: 3 }} aria-label={t("receipt.title")}>
            <TableHead>
              <TableRow>
                <TableCell>{t("receipt.item")}</TableCell>
                <TableCell align="center">{t("receipt.quantity")}</TableCell>
                <TableCell align="center">{t("receipt.unitPrice")}</TableCell>
                <TableCell align="left">{t("receipt.lineTotal")}</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              <TableRow>
                <TableCell>{t("receipt.fee")}</TableCell>
                <TableCell align="center">1</TableCell>
                <TableCell align="center">{formatNumber(data.fee)}</TableCell>
                <TableCell align="left">{money(data.fee)}</TableCell>
              </TableRow>
              {data.stamps.map((stamp) => (
                <TableRow key={stamp.code}>
                  <TableCell>{tx(stamp)}</TableCell>
                  <TableCell align="center">{stamp.quantity}</TableCell>
                  <TableCell align="center">{formatNumber(stamp.price)}</TableCell>
                  <TableCell align="left">{money(stamp.price * stamp.quantity)}</TableCell>
                </TableRow>
              ))}
              <TableRow>
                <TableCell colSpan={3} sx={{ fontWeight: 700, border: 0 }}>
                  {t("receipt.total")}
                </TableCell>
                <TableCell align="left" sx={{ fontWeight: 700, border: 0 }}>
                  {money(data.amount)}
                </TableCell>
              </TableRow>
            </TableBody>
          </Table>
          {data.status === "REFUNDED" && (
            <Alert severity="info" sx={{ mt: 2 }}>
              {t("receipt.refunded", { date: formatDateTime(data.refunded_at) })}
            </Alert>
          )}
          <Typography variant="caption" color="text.secondary" component="p" sx={{ mt: 2 }}>
            {t("receipt.currencyNote")}
          </Typography>
        </CardContent>
      </Card>
    </>
  );
}
