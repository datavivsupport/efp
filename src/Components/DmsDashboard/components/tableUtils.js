/** Alternate rows tinted (Commontable/InvoiceTable.scss .zebra-row). */
export const zebra = (_, index) => (index % 2 === 1 ? "zebra-row" : "");

/** An empty cell shows "-", as on the Approval dashboard's table. */
export const plain = (text) => text || "-";
