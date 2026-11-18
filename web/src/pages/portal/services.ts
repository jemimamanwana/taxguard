import { BadgeCheck, Calculator, CreditCard, FileText, FolderOpen, MessageSquare, Receipt, Scale, UserCog, Wallet, type LucideIcon } from 'lucide-react'
import type { Lang } from '../../lib/i18n'

// Sesotho labels: draft translations - to be reviewed by a native speaker before any pilot.
export type ServiceKey = 'payments' | 'returns' | 'enquiries' | 'forms' | 'tools' | 'objections' | 'einvoicing' | 'account' | 'clearance' | 'profile'

export const SERVICES: { key: ServiceKey; icon: LucideIcon; label: Record<Lang, string>; blurb: Record<Lang, string> }[] = [
  { key: 'payments', icon: CreditCard, label: { en: 'e-Payments', st: 'Litefo tsa elektroniki' },
    blurb: { en: 'Pay VAT and other taxes and get a payment reference', st: 'Lefa VAT le makhetho a mang ’me u fumane nomoro ea tefo' } },
  { key: 'returns', icon: FileText, label: { en: 'File your tax returns', st: 'Faela lipoleloana tsa lekhetho' },
    blurb: { en: 'File VAT, PAYE, withholding tax and income tax returns', st: 'Faela lipoleloana tsa VAT, PAYE, lekhetho le khaotsoang le lekhetho la chelete' } },
  { key: 'enquiries', icon: MessageSquare, label: { en: 'Enquiries & Complaints', st: 'Lipotso le Litletlebo' },
    blurb: { en: 'Ask a question or raise a complaint and track the reply', st: 'Botsa potso kapa u tletlebe ’me u latele karabo' } },
  { key: 'forms', icon: FolderOpen, label: { en: 'Find Forms & Instructions', st: 'Fumana Liforomo le Litaelo' },
    blurb: { en: 'Download forms and step-by-step guides', st: 'Jarolla liforomo le litaelo' } },
  { key: 'tools', icon: Calculator, label: { en: 'Tax Tools & Resources', st: 'Lisebelisoa tsa Lekhetho' },
    blurb: { en: 'VAT calculator, due dates and late-payment estimates', st: 'Sebali sa VAT, matsatsi a ho lefa le likotlo' } },
  { key: 'objections', icon: Scale, label: { en: 'Objections & Appeals', st: 'Likhanyetso le Boipiletso' },
    blurb: { en: 'Object to a decision on your claim, then appeal if needed', st: 'Hanyetsa qeto ka kopo ea hau, ebe u ipiletsa ha ho hlokahala' } },
  { key: 'einvoicing', icon: Receipt, label: { en: 'E-Invoicing (Lekuka)', st: 'Li-invoice tsa Elektroniki (Lekuka)' },
    blurb: { en: 'Issue e-invoices with a verification code', st: 'Ntša li-invoice tse nang le khoutu ea netefatso' } },
  { key: 'account', icon: Wallet, label: { en: 'My account', st: 'Akhaonte ea ka' },
    blurb: { en: 'Balances for every tax type and your account statement', st: 'Lichelete tsa mofuta o mong le o mong oa lekhetho le tlaleho ea akhaonte' } },
  { key: 'clearance', icon: BadgeCheck, label: { en: 'Tax clearance certificate', st: 'Setifikeiti sa tumello ea lekhetho' },
    blurb: { en: 'Check you are compliant and download a certificate', st: 'Hlahloba hore u latela molao ’me u jarolle setifikeiti' } },
  { key: 'profile', icon: UserCog, label: { en: 'Profile and registration', st: 'Profaele le ngoliso' },
    blurb: { en: 'Your registration details and change requests', st: 'Lintlha tsa ngoliso ea hau le likopo tsa phetoho' } },
]

export const STATUS_LABEL: Record<string, Record<Lang, string>> = {
  received: { en: 'Received', st: 'E amohetsoe' },
  in_progress: { en: 'In progress', st: 'E ntse e sebetsoa' },
  resolved: { en: 'Resolved', st: 'E rarollotsoe' },
}

export const OUTCOME_LABEL: Record<string, Record<Lang, string>> = {
  allowed: { en: 'Allowed', st: 'E amohetsoe' },
  partly_allowed: { en: 'Partly allowed', st: 'E amohetsoe ka karolo' },
  disallowed: { en: 'Disallowed', st: 'E hannoe' },
}

export const fmtDate = (iso: string) => iso.slice(0, 10)
