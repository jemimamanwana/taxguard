import { Card, PageHeader } from '../components/ui'
import InvoiceScanner from '../components/InvoiceScanner'

export default function ScanInvoice() {
  return (
    <div>
      <PageHeader title="Scan invoice" sub="Photograph a tax invoice instead of typing it. TaxGuard reads the fields, then checks them against the VAT register, the supplier's own declarations and every stored invoice." />
      <Card><InvoiceScanner /></Card>
    </div>
  )
}
