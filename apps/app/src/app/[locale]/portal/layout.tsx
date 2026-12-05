import type { ReactNode } from 'react'
import type { Metadata } from 'next'
import { getTranslations, setRequestLocale } from 'next-intl/server'
import { logout } from '../actions'
import { selectProfile } from './profile-actions'
import { acceptGuardianConsent } from './consent-actions'
import { getPortalView } from '@/lib/portal/session'
import { getFeatureFlags, requireFeature } from '@/lib/feature-flags/server'
import type { FeatureFlagKey } from '@/lib/feature-flags/registry'
import type { NotificationKind } from '@/lib/portal/types'
import { initials } from '@/lib/portal/format'
import type { NavGroup } from '@/components/portal/portal-nav'
import { PortalShell } from '@/components/portal/portal-shell'
import type { NoticeItem } from '@/components/portal/notifications-bell'
import { GuardianConsentGate, GuardianConsentNotice } from '@/components/portal/guardian-consent'
import { PwaRegistrar } from '@/components/portal/pwa'

/**
 * The portal installs as an app (OOC-51) — only the portal: the manifest is
 * linked from here, so the backoffice and the teacher's door never offer it.
 * The manifest and the service worker are static files (`public/`), outside
 * the middleware. The home-screen icon is `src/app/apple-icon.png`.
 */
export const metadata: Metadata = {
  manifest: '/portal.webmanifest',
  appleWebApp: { capable: true, statusBarStyle: 'default' },
}

export default async function PortalLayout({
  children,
  params,
}: {
  children: ReactNode
  params: Promise<{ locale: string }>
}) {
  const { locale } = await params
  setRequestLocale(locale)
  const t = await getTranslations('portal')

  // The portal as a whole. Off, the student portal simply is not on the air —
  // shell included, so nothing under it can be reached by URL (CLAUDE.md §5).
  await requireFeature('portal')
  const flags = await getFeatureFlags('portal')

  const { student, notifications, profiles, profileId, guardianConsent } = await getPortalView()
  const fullName = `${student.firstName} ${student.lastName}`
  const monogram = initials(student.firstName, student.lastName)

  /**
   * One group. The announced "Área del alumno" (tarefas, provas, sala de aula,
   * estudar — four padlocked rows) left the menu for the owners' demo
   * (30/11/2026): four doors that never open made the menu look unfinished,
   * and the class itself is reached from the home (Classroom and the live
   * Meet). The announcement can come back when one of them is built.
   *
   * `tabBar` diz quem fica fixo na barra de abas do celular
   * (`portal-tabbar.tsx`) — item a item, nunca recortado por posição: a ordem
   * da sidebar responde outra pergunta, e um `slice` mudaria a barra sozinho
   * assim que alguém inserisse uma seção no meio da lista. São as três seções
   * que o aluno abre sem motivo; o resto vai para a folha de "mais".
   *
   * **Pagamentos não fica na barra**: mensalidade e comprovante são visita com
   * hora marcada, não navegação de todo dia — e uma coluna permanente para o
   * dinheiro faz o portal parecer uma cobrança. O aviso de módulo em atraso já
   * chega pelo sino e pelo cadeado no curso, que é o caminho por onde a pessoa
   * realmente entra ali.
   *
   * `shortLabel` só nas fixas cujo nome longo não cabe numa coluna de ~90px.
   */
  const navGroups: NavGroup[] = [
    {
      /* Each section answers to its own flag: a section that is not on the air
         is not offered either, because a padlock here would announce something
         the student cannot be told about yet. */
      items: [
        {
          href: '/portal',
          label: t('nav.dashboard'),
          shortLabel: t('nav.tab_dashboard'),
          icon: 'home' as const,
          tabBar: true,
        },
        ...(flags['portal.courses']
          ? [
              {
                href: '/portal/courses',
                label: t('nav.courses'),
                shortLabel: t('nav.tab_courses'),
                icon: 'courses' as const,
                tabBar: true,
              },
            ]
          : []),
        ...(flags['portal.payments']
          ? [{ href: '/portal/payments', label: t('nav.payments'), icon: 'card' as const }]
          : []),
        ...(flags['portal.procedures']
          ? [
              {
                href: '/portal/enrollment',
                label: t('nav.enrollments'),
                icon: 'enrollment' as const,
              },
            ]
          : []),
        ...(flags['portal.procedures']
          ? [
              {
                /* Solicitudes: what the student asks for (constancia today;
                   freeze and transfer announced). Out of Documentos, which is
                   what the student keeps. */
                href: '/portal/requests',
                label: t('nav.requests'),
                icon: 'clipboard' as const,
              },
            ]
          : []),
        ...(flags['portal.documents']
          ? [
              {
                /* What the student keeps and downloads — opened without a
                   reason, so it stays on the phone's tab bar. */
                href: '/portal/documents',
                label: t('nav.documents'),
                icon: 'documents' as const,
                tabBar: true,
              },
            ]
          : []),
      ],
    },
  ]

  /* A notice is a doorway: each kind opens one section (`notifications-bell`
     holds the map). A notice whose section is off would be a bell that leads
     to a 404, so it is not rung at all. */
  const noticeSection = {
    monthly_payment_due: 'portal.payments',
    // The survey has no flag: it is on while coordination switches it on
    // (Configuración de la supervisión), and the API opens nothing otherwise.
    survey_open: null,
    next_level_invite: 'portal.continue',
    document_ready: 'portal.documents',
  } as const satisfies Record<NotificationKind, FeatureFlagKey | null>

  const noticeItems: NoticeItem[] = notifications
    .filter((n) => {
      const section = noticeSection[n.kind]
      return section === null || flags[section]
    })
    .map((n) => ({
      id: n.id,
      kind: n.kind,
      courseName: n.courseName,
    }))

  return (
    <PortalShell
      portalLabel={t('brand.portal_label')}
      navGroups={navGroups}
      studentName={fullName}
      monogram={monogram}
      notifications={noticeItems}
      logoutAction={logout}
      profiles={profiles}
      currentProfileId={profileId}
      selectProfileAction={selectProfile}
    >
      <PwaRegistrar />
      {/* The guardian's consent (OOC-72). The guardian's account opens a
          pending child on the consent text, in place of every screen of that
          profile; the minor's own account only reads a notice — nothing is
          blocked for the student. */}
      {guardianConsent.canAccept ? (
        <GuardianConsentGate
          childFirstName={student.firstName}
          profileId={profileId}
          version={guardianConsent.version}
          acceptAction={acceptGuardianConsent}
        />
      ) : (
        <>
          {guardianConsent.state === 'pending' && student.guardian && <GuardianConsentNotice />}
          {children}
        </>
      )}
    </PortalShell>
  )
}
