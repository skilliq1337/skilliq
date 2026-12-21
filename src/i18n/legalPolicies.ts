import type { AppLanguage } from '../shared/types.ts';

export type LegalPolicyKind = 'privacy' | 'terms' | 'cookies' | 'accessibility';

export interface LegalPolicySection {
  id: string;
  heading: string;
  paragraphs: string[];
  bullets?: string[];
}

export interface LegalPolicyDocument {
  title: string;
  subtitle: string;
  effectiveDate: string;
  summary: string;
  sections: LegalPolicySection[];
}

export interface LegalPoliciesUiCopy {
  legalBadge: string;
  effectiveLabel: string;
  lastUpdatedLabel: string;
  onThisPage: string;
  summaryHeading: string;
  needHelp: string;
  contactSupport: string;
  officialContact: string;
  ariaPolicies: string;
  builtByLabel: string;
  tabs: {
    privacy: string;
    terms: string;
    cookies: string;
    accessibility: string;
    copyright: string;
    contact: string;
  };
  contactExtras: {
    sendErrorFallback: string;
    ticketErrorFallback: string;
    visitorFallback: string;
    topicLineLabel: string;
    nameLineLabel: string;
    replyEmailLineLabel: string;
    starterMessage: (policyTitle: string) => string;
    copyrightStarterMessage: string;
  };
  docs: Record<LegalPolicyKind, LegalPolicyDocument>;
}

const EN_COPY: LegalPoliciesUiCopy = {
  legalBadge: 'SKILLIQ Legal & Trust',
  effectiveLabel: 'Effective',
  lastUpdatedLabel: 'Last updated',
  onThisPage: 'On this page',
  summaryHeading: 'Plain-English Summary',
  needHelp: 'Need help with a privacy request, account deletion, or policy question?',
  contactSupport: 'Contact Support',
  officialContact: 'Official contact',
  ariaPolicies: 'Legal and trust pages',
  builtByLabel: 'Built by',
  tabs: {
    privacy: 'Privacy Policy',
    terms: 'Terms of Service',
    cookies: 'Cookie Policy',
    accessibility: 'Accessibility',
    copyright: 'Copyright & Disclaimer',
    contact: 'Contact Us',
  },
  contactExtras: {
    sendErrorFallback: 'Unable to send your message right now.',
    ticketErrorFallback: 'Unable to send support ticket.',
    visitorFallback: 'SKILLIQ Visitor',
    topicLineLabel: 'Topic',
    nameLineLabel: 'Name',
    replyEmailLineLabel: 'Reply Email',
    starterMessage: (policyTitle) =>
      `Hello SKILLIQ team,\n\nI have a question regarding the ${policyTitle}: `,
    copyrightStarterMessage:
      'Playlist / Video URL:\nChannel Name:\nRequested Action (Remove / Update): ',
  },
  docs: {
    privacy: {
      title: 'Privacy Policy',
      subtitle:
        'How SKILLIQ collects, uses, protects, and deletes personal data across our web app and desktop applications.',
      effectiveDate: 'December 21, 2026',
      summary:
        'We only collect the minimum data needed to run your learning account, sync course progress, verify certificates, and keep the platform safe. We never sell personal data to third parties or run invasive ad trackers.',
      sections: [
        {
          id: 'who-we-are',
          heading: '1. Who We Are & Scope',
          paragraphs: [
            'SKILLIQ (https://skilliq1337.online) is a structured digital learning platform that organizes open educational playlists, hands-on projects, and masterclasses into sequential learning paths with progress tracking, smart notes, and verifiable certificates.',
            'This Privacy Policy applies to all visitors, registered learners, partner creators, and administrators using the SKILLIQ website and the SKILLIQ Desktop application on Windows, macOS, and Linux.',
          ],
        },
        {
          id: 'data-we-collect',
          heading: '2. Information We Collect',
          paragraphs: ['We limit collection strictly to information necessary for core platform functionality:'],
          bullets: [
            'Account & Identity Data: When you sign in with Google or email/password, Firebase Authentication provides your display name, email address, profile photo URL, and unique account ID.',
            'Learning Progress & Study Records: Enrolled courses, completed lessons, timestamps, watch progress, study streaks, XP earned, smart notes, bookmarks, and earned certificate records.',
            'Community & Support Content: Messages, reactions, and study group activity you voluntarily submit inside the Community section, plus support ticket descriptions sent to our help desk.',
            'Technical & Security Telemetry: Basic device/platform type, online/offline sync status, and short-lived operational logs used strictly to prevent abuse, fix bugs, and enforce rate limits.',
          ],
        },
        {
          id: 'how-we-use-data',
          heading: '3. How We Use Your Information',
          paragraphs: ['We process personal data exclusively to operate, improve, and protect SKILLIQ:'],
          bullets: [
            'Authenticate your account and synchronize your learning progress across web and desktop devices.',
            'Calculate sequential lesson unlocks, XP milestones, achievements, and issue cryptographically verifiable completion certificates.',
            'Display public profile summaries and creator attributions inside the Learners Directory and certificate verification page (only details you choose to share or public verification status).',
            'Respond to help desk tickets, copyright notices, creator partnership inquiries, and privacy requests.',
            'Prevent spam, cheating, automated scraping, unauthorized access, and service disruptions.',
          ],
        },
        {
          id: 'youtube-api',
          heading: '4. YouTube API Services & Third-Party Content',
          paragraphs: [
            'SKILLIQ uses the official YouTube Data API Services and YouTube IFrame Player API to display playlist metadata, creator avatars, channel attribution, public statistics (views, likes, comments, subscribers), and embedded video lessons.',
            'When you play a lesson video, YouTube may process technical playback information under the Google Privacy Policy (https://policies.google.com/privacy) and YouTube Terms of Service (https://www.youtube.com/t/terms). SKILLIQ never downloads, re-hosts, or modifies YouTube video streams.',
          ],
        },
        {
          id: 'local-offline',
          heading: '5. Desktop Offline Storage & Local Caches',
          paragraphs: [
            'On the SKILLIQ Desktop application and modern browsers, we store a local cache of the course catalog, your study preferences, theme/language settings, recent searches, and queued offline progress events on your device.',
            'When your device reconnects to the internet, queued progress updates securely sync with Firebase Firestore so your streak and lessons stay up to date.',
          ],
        },
        {
          id: 'sharing-security',
          heading: '6. Data Sharing, Storage & Security',
          paragraphs: [
            'We do not sell, rent, or trade your personal information. We only share data with trusted infrastructure providers required to operate SKILLIQ:',
          ],
          bullets: [
            'Google Firebase (Authentication & Cloud Firestore) for secure login, database storage, and access-controlled security rules.',
            'Vercel / Cloud Hosting for serving the web application and secure API proxy endpoints over encrypted HTTPS/TLS connections.',
            'Legal Compliance: We may disclose limited information if strictly required by applicable law, court order, or to protect platform security and user safety.',
          ],
        },
        {
          id: 'retention-rights',
          heading: '7. Data Retention & Your Privacy Rights',
          paragraphs: [
            'We retain your account and learning records for as long as your account remains active or as needed to maintain certificate verification authenticity. Regardless of your location (including GDPR in the EU/EEA and CCPA/CPRA in California), you have the right to:',
          ],
          bullets: [
            'Access a copy of the personal data associated with your account.',
            'Update or correct inaccurate profile details directly in Settings.',
            'Request permanent deletion of your account, personal notes, and private records.',
            'Withdraw consent for optional communications or adjust your public profile visibility.',
          ],
        },
        {
          id: 'children',
          heading: '8. Children’s Privacy',
          paragraphs: [
            'SKILLIQ is intended for general educational audiences and is not directed at children under 13 (or the minimum digital consent age in your jurisdiction). If we learn that personal data from a child was collected without required consent, we will promptly delete it.',
          ],
        },
        {
          id: 'updates-contact',
          heading: '9. Changes & Privacy Contact',
          paragraphs: [
            'We may update this Privacy Policy as features evolve. Material changes will be reflected by updating the Effective Date at the top of this page.',
            'To exercise any privacy right or ask a question, email us at support@skilliq1337.online or use the Contact Us page.',
          ],
        },
      ],
    },
    terms: {
      title: 'Terms of Service',
      subtitle:
        'The terms governing access to SKILLIQ courses, projects, masterclasses, certificates, community features, and desktop software.',
      effectiveDate: 'December 21, 2026',
      summary:
        'By using SKILLIQ, you agree to respect original creators, keep your account secure, earn progress and certificates honestly, and follow community guidelines.',
      sections: [
        {
          id: 'acceptance',
          heading: '1. Acceptance of Terms',
          paragraphs: [
            'By accessing https://skilliq1337.online or installing SKILLIQ Desktop, you agree to be bound by these Terms of Service, our Privacy Policy, Cookie Policy, and Copyright & Disclaimer Policy.',
            'If you do not agree with these terms, please discontinue use of the platform.',
          ],
        },
        {
          id: 'accounts',
          heading: '2. Accounts & Eligibility',
          paragraphs: [
            'You may browse public courses, projects, masterclasses, and creator profiles without creating an account. Creating an account unlocks progress saving, smart notes, XP, certificates, and community features.',
          ],
          bullets: [
            'Provide accurate account information and keep your login credentials confidential.',
            'You are responsible for all activity occurring under your account.',
            'Accounts must not be shared, sold, or used to impersonate other learners, creators, or SKILLIQ staff.',
          ],
        },
        {
          id: 'content-attribution',
          heading: '3. Educational Content & Creator Attribution',
          paragraphs: [
            'Embedded video courses, projects, and masterclasses remain the intellectual property of their original creators and are embedded via the official YouTube IFrame Player API.',
            'SKILLIQ provides the structured curriculum wrapper, sequential progress tracking, study tools, and certificates of completion on our platform. We do not claim ownership of third-party videos.',
          ],
        },
        {
          id: 'certificates-integrity',
          heading: '4. Sequential Learning & Certificate Integrity',
          paragraphs: [
            'SKILLIQ certificates confirm that an account completed a structured learning path according to our platform tracking rules.',
          ],
          bullets: [
            'Certificates are not accredited university degrees unless explicitly stated.',
            'Bypassing playback validation, automating lesson completions, or falsifying certificate IDs is prohibited and may result in certificate revocation or account suspension.',
            'Standalone masterclasses do not issue course completion certificates.',
          ],
        },
        {
          id: 'community-conduct',
          heading: '5. Community & Acceptable Use',
          paragraphs: [
            'When participating in the Learners Community, direct messages, or study groups, you agree not to:',
          ],
          bullets: [
            'Post harassment, hate speech, spam, malware, illegal material, or deceptive links.',
            'Attempt to exploit, scrape, reverse-engineer, overload, or bypass security controls and rate limits.',
            'Distribute copyrighted material without permission.',
          ],
        },
        {
          id: 'desktop-license',
          heading: '6. Desktop App License',
          paragraphs: [
            'SKILLIQ grants you a personal, non-exclusive, revocable, royalty-free license to install and use the official SKILLIQ Desktop application for lawful educational purposes.',
          ],
        },
        {
          id: 'disclaimers',
          heading: '7. Availability, Disclaimers & Liability',
          paragraphs: [
            'SKILLIQ is provided on an "as is" and "as available" basis. While we strive for continuous uptime and accurate metadata, we cannot guarantee uninterrupted availability of third-party services such as YouTube video embeds.',
            'To the fullest extent permitted by law, SKILLIQ and its maintainers are not liable for indirect, incidental, or consequential damages arising from your use of the platform or reliance on third-party video content.',
          ],
        },
        {
          id: 'termination-changes',
          heading: '8. Termination & Updates',
          paragraphs: [
            'We reserve the right to suspend or terminate accounts that violate these terms or threaten platform security. You may stop using SKILLIQ or request account deletion at any time.',
            'Continued use of SKILLIQ after updates to these Terms indicates acceptance of the revised version.',
          ],
        },
      ],
    },
    cookies: {
      title: 'Cookie Policy',
      subtitle:
        'Transparent breakdown of how SKILLIQ uses browser storage, session tokens, preferences, and third-party YouTube player cookies.',
      effectiveDate: 'December 21, 2026',
      summary:
        'SKILLIQ uses essential storage strictly to keep you signed in, remember your theme and language, and support offline study. We do not use invasive cross-site advertising cookies.',
      sections: [
        {
          id: 'what-is-storage',
          heading: '1. What Are Cookies & Local Storage?',
          paragraphs: [
            'Cookies, localStorage, and IndexedDB are small pieces of data stored by your browser or desktop app to remember your preferences, keep your login session active, and cache resources for faster and offline access.',
          ],
        },
        {
          id: 'categories-we-use',
          heading: '2. Categories of Storage We Use',
          paragraphs: ['We categorize storage strictly by purpose:'],
          bullets: [
            'Essential Authentication & Security: Managed by Firebase Authentication to keep you securely signed in and prevent unauthorized requests.',
            'User Preferences: Remembers your selected theme (Light/Dark), interface language (English, French, Spanish, Arabic), preferred content languages, and sidebar state.',
            'Offline Study & Performance Cache: Stores course metadata, queued offline progress updates, and recent search terms locally so the app loads rapidly and remains responsive offline.',
            'Third-Party Video Player Cookies: When you play an embedded lesson, YouTube may set playback, quality, or security cookies controlled directly by Google/YouTube.',
          ],
        },
        {
          id: 'no-ad-tracking',
          heading: '3. No Third-Party Advertising Trackers',
          paragraphs: [
            'SKILLIQ does not embed third-party ad networks, behavioral retargeting pixels, or data-broker tracking scripts.',
          ],
        },
        {
          id: 'managing-cookies',
          heading: '4. How to Control or Clear Storage',
          paragraphs: [
            'You can view, block, or clear cookies and local site data at any time through your browser settings (Chrome, Firefox, Safari, Edge) or by clearing app data in SKILLIQ Desktop. Note that blocking essential authentication storage will prevent signing in and syncing progress.',
          ],
        },
      ],
    },
    accessibility: {
      title: 'Accessibility',
      subtitle:
        'Our commitment to making structured digital learning usable and inclusive for every learner across devices and assistive technologies.',
      effectiveDate: 'December 21, 2026',
      summary:
        'SKILLIQ targets WCAG 2.1 AA contrast and keyboard usability standards, supports right-to-left (Arabic) layouts, respects reduced-motion preferences, and exposes captions inside embedded lessons.',
      sections: [
        {
          id: 'standards',
          heading: '1. Standards & Design Approach',
          paragraphs: [
            'We design SKILLIQ with clarity, contrast, and responsive structure across desktop, tablet, and mobile viewports.',
          ],
          bullets: [
            'Color & Contrast: Light and dark themes are tuned for high readability with text labels paired alongside status colors.',
            'Keyboard Navigation: Menus, modals, command search (Ctrl/Cmd+K), tabs, and form controls support keyboard focus and Escape dismissal.',
            'Multilingual & RTL Support: Full interface translation across English, French, Spanish, and Arabic with native right-to-left layout direction.',
            'Motion Preferences: Animations respect the system prefers-reduced-motion setting, including disabling the decorative custom cursor and floating parallax motion.',
            'Video Accessibility: Where provided by the original creator on YouTube, learners can toggle closed captions/subtitles and playback controls directly inside the lesson player.',
          ],
        },
        {
          id: 'feedback',
          heading: '2. Reporting an Accessibility Barrier',
          paragraphs: [
            'We continuously improve keyboard navigation, screen-reader labels, and contrast across new pages. If you encounter any barrier while learning on SKILLIQ, please contact us with the page URL and a short description so we can prioritize a fix.',
          ],
        },
      ],
    },
  },
};

const FR_COPY: LegalPoliciesUiCopy = {
  legalBadge: 'SKILLIQ Juridique & Confiance',
  effectiveLabel: 'En vigueur le',
  lastUpdatedLabel: 'Dernière mise à jour',
  onThisPage: 'Sur cette page',
  summaryHeading: 'Résumé simple',
  needHelp: 'Besoin d’aide pour une demande de confidentialité, suppression de compte ou question ?',
  contactSupport: 'Contacter le support',
  officialContact: 'Contact officiel',
  ariaPolicies: 'Pages juridiques et de confiance',
  builtByLabel: 'Conçu par',
  tabs: {
    privacy: 'Politique de confidentialité',
    terms: 'Conditions d’utilisation',
    cookies: 'Politique des cookies',
    accessibility: 'Accessibilité',
    copyright: 'Droits d’auteur & Clause',
    contact: 'Contactez-nous',
  },
  contactExtras: {
    sendErrorFallback: 'Impossible d’envoyer votre message pour le moment.',
    ticketErrorFallback: 'Impossible d’envoyer le ticket de support.',
    visitorFallback: 'Visiteur SKILLIQ',
    topicLineLabel: 'Sujet',
    nameLineLabel: 'Nom',
    replyEmailLineLabel: 'E-mail de réponse',
    starterMessage: (policyTitle) =>
      `Bonjour l’équipe SKILLIQ,\n\nJ’ai une question concernant : ${policyTitle} : `,
    copyrightStarterMessage:
      'URL de la playlist / vidéo :\nNom de la chaîne :\nAction souhaitée (Supprimer / Mettre à jour) : ',
  },
  docs: {
    privacy: {
      title: 'Politique de confidentialité',
      subtitle:
        'Comment SKILLIQ collecte, utilise, protège et supprime vos données personnelles sur le web et les applications de bureau.',
      effectiveDate: '21 décembre 2026',
      summary:
        'Nous collectons uniquement le minimum nécessaire pour faire fonctionner votre compte, synchroniser votre progression, vérifier vos certificats et sécuriser la plateforme. Nous ne vendons jamais vos données personnelles.',
      sections: [
        {
          id: 'who-we-are',
          heading: '1. Qui sommes-nous et champ d’application',
          paragraphs: [
            'SKILLIQ (https://skilliq1337.online) est une plateforme d’apprentissage numérique structuré qui transforme les playlists éducatives ouvertes, projets pratiques et masterclasses en parcours séquentiels avec suivi, notes intelligentes et certificats vérifiables.',
            'Cette politique s’applique à tous les visiteurs, apprenants inscrits, créateurs partenaires et administrateurs utilisant le site web SKILLIQ et l’application desktop (Windows, macOS, Linux).',
          ],
        },
        {
          id: 'data-we-collect',
          heading: '2. Données que nous collectons',
          paragraphs: ['Nous limitons la collecte aux données strictement nécessaires :'],
          bullets: [
            'Identité du compte : Nom affiché, adresse e-mail, photo de profil et identifiant unique fournis par Firebase Authentication lors de la connexion Google ou e-mail/mot de passe.',
            'Progression d’apprentissage : Cours suivis, leçons terminées, horodatages, séries d’étude, XP gagnés, notes intelligentes, favoris et certificats obtenus.',
            'Communauté et support : Messages, réactions, groupes d’étude publiés volontairement et tickets envoyés au support.',
            'Télémétrie technique et sécurité : Type d’appareil, état hors ligne/en ligne et journaux courts utilisés uniquement pour prévenir les abus, corriger les bugs et appliquer les limites de requêtes.',
          ],
        },
        {
          id: 'how-we-use-data',
          heading: '3. Utilisation de vos données',
          paragraphs: ['Vos données sont traitées exclusivement pour exploiter et sécuriser SKILLIQ :'],
          bullets: [
            'Authentifier votre compte et synchroniser votre progression entre le web et l’application de bureau.',
            'Calculer le déblocage séquentiel des leçons, les paliers XP, les badges et émettre des certificats vérifiables.',
            'Afficher votre profil public ou la vérification des certificats uniquement selon vos paramètres de confidentialité.',
            'Répondre aux tickets d’assistance, demandes de droits d’auteur, partenariats créateurs et demandes de confidentialité.',
            'Prévenir le spam, la fraude, le scraping automatisé et les interruptions de service.',
          ],
        },
        {
          id: 'youtube-api',
          heading: '4. Services API YouTube & contenus tiers',
          paragraphs: [
            'SKILLIQ utilise les API officielles YouTube Data et YouTube IFrame Player pour afficher les playlists, avatars des créateurs, attributions, statistiques publiques (vues, mentions J’aime, commentaires, abonnés) et lecteurs vidéo intégrés.',
            'Lors de la lecture d’une leçon, YouTube peut traiter des données techniques selon la politique de confidentialité de Google (https://policies.google.com/privacy) et les conditions d’utilisation de YouTube (https://www.youtube.com/t/terms). SKILLIQ ne télécharge et ne réhéberge jamais les flux vidéo.',
          ],
        },
        {
          id: 'local-offline',
          heading: '5. Stockage hors ligne & caches locaux',
          paragraphs: [
            'Sur SKILLIQ Desktop et les navigateurs modernes, un cache local conserve le catalogue, vos préférences de thème/langue, vos recherches récentes et la file d’attente des progrès hors ligne.',
            'Dès le retour de la connexion Internet, les progrès en attente sont synchronisés de façon sécurisée avec Firebase Firestore.',
          ],
        },
        {
          id: 'sharing-security',
          heading: '6. Partage, hébergement et sécurité',
          paragraphs: [
            'Nous ne vendons ni ne louons jamais vos données. Nous les partageons uniquement avec nos prestataires d’infrastructure essentiels :',
          ],
          bullets: [
            'Google Firebase (Authentication & Cloud Firestore) pour la connexion sécurisée et le stockage protégé par des règles d’accès.',
            'Vercel / Hébergement Cloud pour diffuser l’application web et les endpoints API via HTTPS/TLS chiffré.',
            'Conformité légale : divulgation limitée uniquement si la loi l’exige.',
          ],
        },
        {
          id: 'retention-rights',
          heading: '7. Conservation & vos droits (RGPD / CCPA)',
          paragraphs: [
            'Nous conservons vos données tant que votre compte reste actif ou pour préserver la vérification des certificats. Vous disposez des droits suivants :',
          ],
          bullets: [
            'Accéder à une copie de vos données personnelles.',
            'Corriger vos informations de profil dans les Paramètres.',
            'Demander la suppression définitive de votre compte et de vos notes privées.',
            'Ajuster la visibilité de votre profil public à tout moment.',
          ],
        },
        {
          id: 'children',
          heading: '8. Protection des mineurs',
          paragraphs: [
            'SKILLIQ n’est pas destiné aux enfants de moins de 13 ans (ou l’âge légal requis dans votre pays). Toute donnée collectée sans consentement requis sera rapidement supprimée.',
          ],
        },
        {
          id: 'updates-contact',
          heading: '9. Mises à jour & contact confidentialité',
          paragraphs: [
            'Cette politique peut évoluer avec la plateforme. Les changements importants mettent à jour la date d’entrée en vigueur en haut de cette page.',
            'Pour toute demande, écrivez à support@skilliq1337.online ou utilisez la page Contactez-nous.',
          ],
        },
      ],
    },
    terms: {
      title: 'Conditions d’utilisation',
      subtitle:
        'Les règles régissant l’accès aux cours, projets, masterclasses, certificats, communauté et application desktop SKILLIQ.',
      effectiveDate: '21 décembre 2026',
      summary:
        'En utilisant SKILLIQ, vous acceptez de respecter les créateurs originaux, de sécuriser votre compte, d’obtenir vos certificats honnêtement et de respecter les règles de la communauté.',
      sections: [
        {
          id: 'acceptance',
          heading: '1. Acceptation des conditions',
          paragraphs: [
            'En accédant à https://skilliq1337.online ou en installant SKILLIQ Desktop, vous acceptez les présentes conditions ainsi que nos politiques de confidentialité, cookies et droits d’auteur.',
            'Si vous n’acceptez pas ces conditions, veuillez cesser d’utiliser la plateforme.',
          ],
        },
        {
          id: 'accounts',
          heading: '2. Comptes et éligibilité',
          paragraphs: [
            'La consultation publique du catalogue est libre sans compte. La création d’un compte active la sauvegarde de progression, les notes, l’XP, les certificats et la communauté.',
          ],
          bullets: [
            'Fournissez des informations exactes et gardez vos identifiants confidentiels.',
            'Vous êtes responsable de l’activité réalisée via votre compte.',
            'Le partage, la vente ou l’usurpation d’identité sur un compte sont interdits.',
          ],
        },
        {
          id: 'content-attribution',
          heading: '3. Contenu éducatif et attribution',
          paragraphs: [
            'Les vidéos intégrées appartiennent à leurs créateurs originaux et sont diffusées via l’API officielle YouTube IFrame Player.',
            'SKILLIQ fournit la structure pédagogique, le suivi séquentiel, les outils d’étude et les certificats de réussite sur la plateforme.',
          ],
        },
        {
          id: 'certificates-integrity',
          heading: '4. Intégrité des certificats',
          paragraphs: [
            'Les certificats SKILLIQ attestent qu’un compte a complété un parcours selon nos règles de suivi.',
          ],
          bullets: [
            'Les certificats ne sont pas des diplômes universitaires accrédités sauf mention explicite.',
            'Contourner la validation de lecture, automatiser les leçons ou falsifier un certificat entraîne la révocation ou la suspension du compte.',
            'Les masterclasses autonomes ne délivrent pas de certificat de cours.',
          ],
        },
        {
          id: 'community-conduct',
          heading: '5. Conduite communautaire et usage acceptable',
          paragraphs: ['Dans la communauté, les messages directs et groupes d’étude, il est interdit de :'],
          bullets: [
            'Publier du harcèlement, des propos haineux, du spam, des logiciels malveillants ou des liens trompeurs.',
            'Tenter d’exploiter, scraper, rétro-concevoir ou contourner les contrôles de sécurité.',
            'Diffuser du contenu protégé sans autorisation.',
          ],
        },
        {
          id: 'desktop-license',
          heading: '6. Licence de l’application Desktop',
          paragraphs: [
            'SKILLIQ vous accorde une licence personnelle, non exclusive, révocable et gratuite pour installer et utiliser l’application officielle SKILLIQ Desktop à des fins éducatives légales.',
          ],
        },
        {
          id: 'disclaimers',
          heading: '7. Disponibilité et limitation de responsabilité',
          paragraphs: [
            'SKILLIQ est fourni « en l’état ». Nous ne pouvons garantir une disponibilité ininterrompue des services tiers comme les vidéos intégrées YouTube.',
            'Dans les limites autorisées par la loi, SKILLIQ décline toute responsabilité pour les dommages indirects liés à l’utilisation de la plateforme.',
          ],
        },
        {
          id: 'termination-changes',
          heading: '8. Suspension et mises à jour',
          paragraphs: [
            'Nous pouvons suspendre les comptes violant ces conditions. Vous pouvez demander la suppression de votre compte à tout moment.',
            'L’utilisation continue de SKILLIQ après mise à jour vaut acceptation de la nouvelle version.',
          ],
        },
      ],
    },
    cookies: {
      title: 'Politique des cookies',
      subtitle:
        'Détail transparent du stockage local, jetons de session, préférences et cookies tiers du lecteur YouTube.',
      effectiveDate: '21 décembre 2026',
      summary:
        'SKILLIQ utilise uniquement le stockage essentiel pour maintenir votre session, retenir votre thème et votre langue et permettre l’étude hors ligne. Aucun traqueur publicitaire invasif.',
      sections: [
        {
          id: 'what-is-storage',
          heading: '1. Que sont les cookies et le stockage local ?',
          paragraphs: [
            'Les cookies, localStorage et IndexedDB sont de petits éléments enregistrés par votre navigateur ou application desktop pour mémoriser vos préférences et accélérer l’accès hors ligne.',
          ],
        },
        {
          id: 'categories-we-use',
          heading: '2. Catégories de stockage utilisées',
          paragraphs: ['Nous classons le stockage strictement par finalité :'],
          bullets: [
            'Authentification et sécurité essentielles : gérées par Firebase Authentication pour sécuriser votre connexion.',
            'Préférences utilisateur : thème (clair/sombre), langue d’interface (EN, FR, ES, AR), langues de contenu et état du menu.',
            'Cache hors ligne & performance : catalogue local, progression en attente de synchronisation et recherches récentes.',
            'Cookies tiers du lecteur vidéo : YouTube peut définir des cookies techniques de lecture et sécurité contrôlés par Google/YouTube.',
          ],
        },
        {
          id: 'no-ad-tracking',
          heading: '3. Aucun traqueur publicitaire tiers',
          paragraphs: [
            'SKILLIQ n’intègre ni réseaux publicitaires tiers, ni pixels de reciblage, ni scripts de courtiers en données.',
          ],
        },
        {
          id: 'managing-cookies',
          heading: '4. Gérer ou effacer le stockage',
          paragraphs: [
            'Vous pouvez consulter, bloquer ou effacer ces données à tout moment depuis les paramètres de votre navigateur ou de SKILLIQ Desktop. Bloquer le stockage d’authentification empêchera la connexion.',
          ],
        },
      ],
    },
    accessibility: {
      title: 'Accessibilité',
      subtitle:
        'Notre engagement pour rendre l’apprentissage numérique structuré inclusif sur tous les appareils et technologies d’assistance.',
      effectiveDate: '21 décembre 2026',
      summary:
        'SKILLIQ vise les standards WCAG 2.1 AA, prend en charge l’arabe de droite à gauche (RTL), respecte la préférence de réduction des animations et intègre les sous-titres YouTube.',
      sections: [
        {
          id: 'standards',
          heading: '1. Normes et approche de conception',
          paragraphs: [
            'Nous concevons SKILLIQ avec un contraste élevé, une lisibilité claire et une mise en page responsive sur ordinateur, tablette et mobile.',
          ],
          bullets: [
            'Couleur et contraste : modes clair et sombre optimisés avec libellés texte associés aux états.',
            'Navigation clavier : menus, modales, recherche rapide (Ctrl/Cmd+K), onglets et formulaires accessibles au clavier.',
            'Multilingue et RTL : traduction complète en anglais, français, espagnol et arabe avec direction RTL native.',
            'Réduction des animations : respect de prefers-reduced-motion, y compris la désactivation du curseur personnalisé et des effets parallaxe.',
            'Accessibilité vidéo : sous-titres et commandes de lecture YouTube directement disponibles dans le lecteur.',
          ],
        },
        {
          id: 'feedback',
          heading: '2. Signaler un obstacle d’accessibilité',
          paragraphs: [
            'Si vous rencontrez une difficulté d’accès sur SKILLIQ, contactez-nous avec l’URL de la page concernée afin que nous puissions corriger rapidement.',
          ],
        },
      ],
    },
  },
};

const ES_COPY: LegalPoliciesUiCopy = {
  legalBadge: 'SKILLIQ Legal y Confianza',
  effectiveLabel: 'Vigente desde',
  lastUpdatedLabel: 'Última actualización',
  onThisPage: 'En esta página',
  summaryHeading: 'Resumen claro',
  needHelp: '¿Necesitas ayuda con privacidad, eliminación de cuenta o alguna política?',
  contactSupport: 'Contactar soporte',
  officialContact: 'Contacto oficial',
  ariaPolicies: 'Páginas legales y de confianza',
  builtByLabel: 'Creado por',
  tabs: {
    privacy: 'Política de privacidad',
    terms: 'Términos de servicio',
    cookies: 'Política de cookies',
    accessibility: 'Accesibilidad',
    copyright: 'Derechos de autor y aviso',
    contact: 'Contáctanos',
  },
  contactExtras: {
    sendErrorFallback: 'No se pudo enviar tu mensaje en este momento.',
    ticketErrorFallback: 'No se pudo enviar el ticket de soporte.',
    visitorFallback: 'Visitante de SKILLIQ',
    topicLineLabel: 'Tema',
    nameLineLabel: 'Nombre',
    replyEmailLineLabel: 'Correo de respuesta',
    starterMessage: (policyTitle) =>
      `Hola equipo de SKILLIQ,\n\nTengo una consulta sobre ${policyTitle}: `,
    copyrightStarterMessage:
      'URL de playlist / video:\nNombre del canal:\nAcción solicitada (Eliminar / Actualizar): ',
  },
  docs: {
    privacy: {
      title: 'Política de privacidad',
      subtitle:
        'Cómo SKILLIQ recopila, utiliza, protege y elimina los datos personales en nuestra web y aplicaciones de escritorio.',
      effectiveDate: '21 de diciembre de 2026',
      summary:
        'Solo recopilamos los datos mínimos necesarios para gestionar tu cuenta, sincronizar tu progreso, verificar certificados y proteger la plataforma. Nunca vendemos tus datos personales.',
      sections: [
        {
          id: 'who-we-are',
          heading: '1. Quiénes somos y alcance',
          paragraphs: [
            'SKILLIQ (https://skilliq1337.online) es una plataforma educativa estructurada que organiza playlists educativas abiertas, proyectos prácticos y masterclasses en rutas secuenciales con seguimiento, notas inteligentes y certificados verificables.',
            'Esta política aplica a todos los visitantes, estudiantes registrados, creadores asociados y administradores en la web y en SKILLIQ Desktop (Windows, macOS y Linux).',
          ],
        },
        {
          id: 'data-we-collect',
          heading: '2. Información que recopilamos',
          paragraphs: ['Limitamos la recopilación únicamente a los datos esenciales:'],
          bullets: [
            'Cuenta e identidad: Nombre visible, correo electrónico, foto de perfil e ID único proporcionados por Firebase Authentication.',
            'Progreso educativo: Cursos inscritos, lecciones completadas, marcas de tiempo, rachas, XP, notas inteligentes, marcadores y certificados.',
            'Comunidad y soporte: Mensajes, reacciones, grupos de estudio enviados voluntariamente y tickets de soporte.',
            'Telemetría técnica y seguridad: Tipo de dispositivo, estado online/offline y registros breves para prevenir abusos y corregir errores.',
          ],
        },
        {
          id: 'how-we-use-data',
          heading: '3. Cómo usamos tu información',
          paragraphs: ['Procesamos tus datos exclusivamente para operar y mejorar SKILLIQ:'],
          bullets: [
            'Autenticar tu cuenta y sincronizar tu progreso entre web y escritorio.',
            'Calcular desbloqueos secuenciales, XP, logros y emitir certificados verificables.',
            'Mostrar perfiles públicos y verificación de certificados según tus ajustes de privacidad.',
            'Responder tickets de soporte, avisos de derechos de autor, alianzas y solicitudes de privacidad.',
            'Prevenir spam, trampas, scraping automatizado y accesos no autorizados.',
          ],
        },
        {
          id: 'youtube-api',
          heading: '4. Servicios API de YouTube y terceros',
          paragraphs: [
            'SKILLIQ utiliza las API oficiales de YouTube Data y YouTube IFrame Player para mostrar metadatos, avatares, atribución de creadores, estadísticas públicas (vistas, me gusta, comentarios, suscriptores) y reproductores integrados.',
            'Al reproducir una lección, YouTube puede procesar datos técnicos bajo la Política de Privacidad de Google (https://policies.google.com/privacy) y los Términos de YouTube (https://www.youtube.com/t/terms). Nunca descargamos ni re-alojamos videos.',
          ],
        },
        {
          id: 'local-offline',
          heading: '5. Almacenamiento offline y caché local',
          paragraphs: [
            'En SKILLIQ Desktop y navegadores modernos guardamos en caché el catálogo, tus preferencias de tema/idioma, búsquedas recientes y eventos de progreso en cola offline.',
            'Al recuperar conexión, los avances se sincronizan de forma segura con Firebase Firestore.',
          ],
        },
        {
          id: 'sharing-security',
          heading: '6. Compartición, almacenamiento y seguridad',
          paragraphs: [
            'No vendemos ni alquilamos tus datos. Solo compartimos información con proveedores de infraestructura necesarios:',
          ],
          bullets: [
            'Google Firebase (Authentication y Cloud Firestore) para acceso seguro y base de datos con reglas estrictas.',
            'Vercel / Hosting en la nube para servir la web y la API bajo HTTPS/TLS cifrado.',
            'Cumplimiento legal: divulgación limitada solo si la ley lo exige.',
          ],
        },
        {
          id: 'retention-rights',
          heading: '7. Retención y tus derechos (RGPD / CCPA)',
          paragraphs: [
            'Conservamos los registros mientras tu cuenta esté activa o sea necesario para validar certificados. Tienes derecho a:',
          ],
          bullets: [
            'Solicitar una copia de tus datos personales.',
            'Actualizar tu información directamente en Ajustes.',
            'Solicitar la eliminación permanente de tu cuenta y notas privadas.',
            'Controlar la visibilidad pública de tu perfil.',
          ],
        },
        {
          id: 'children',
          heading: '8. Privacidad de menores',
          paragraphs: [
            'SKILLIQ no está dirigido a menores de 13 años (o la edad mínima legal en tu jurisdicción). Cualquier dato recopilado sin consentimiento será eliminado de inmediato.',
          ],
        },
        {
          id: 'updates-contact',
          heading: '9. Cambios y contacto',
          paragraphs: [
            'Actualizaremos la fecha de vigencia cuando haya cambios relevantes en esta política.',
            'Para ejercer tus derechos, escríbenos a support@skilliq1337.online o visita Contáctanos.',
          ],
        },
      ],
    },
    terms: {
      title: 'Términos de servicio',
      subtitle:
        'Las condiciones que rigen el acceso a cursos, proyectos, masterclasses, certificados, comunidad y software de escritorio de SKILLIQ.',
      effectiveDate: '21 de diciembre de 2026',
      summary:
        'Al usar SKILLIQ aceptas respetar a los creadores originales, proteger tu cuenta, obtener certificados con honestidad y seguir las normas de la comunidad.',
      sections: [
        {
          id: 'acceptance',
          heading: '1. Aceptación de los términos',
          paragraphs: [
            'Al acceder a https://skilliq1337.online o instalar SKILLIQ Desktop, aceptas estos Términos de servicio junto con las políticas de privacidad, cookies y derechos de autor.',
            'Si no estás de acuerdo, por favor deja de utilizar la plataforma.',
          ],
        },
        {
          id: 'accounts',
          heading: '2. Cuentas y elegibilidad',
          paragraphs: [
            'Puedes explorar cursos, proyectos, masterclasses y creadores sin cuenta. Crear una cuenta habilita el progreso sincronizado, notas, XP, certificados y comunidad.',
          ],
          bullets: [
            'Proporciona datos veraces y protege tus credenciales de acceso.',
            'Eres responsable de toda actividad realizada desde tu cuenta.',
            'No está permitido compartir, vender ni suplantar identidades.',
          ],
        },
        {
          id: 'content-attribution',
          heading: '3. Contenido educativo y atribución',
          paragraphs: [
            'Los videos integrados pertenecen a sus creadores originales y se reproducen mediante el reproductor oficial de YouTube.',
            'SKILLIQ ofrece la estructura del temario, progreso secuencial, herramientas de estudio y certificados propios de finalización.',
          ],
        },
        {
          id: 'certificates-integrity',
          heading: '4. Integridad de los certificados',
          paragraphs: [
            'Los certificados SKILLIQ acreditan la finalización de una ruta según nuestras reglas de seguimiento.',
          ],
          bullets: [
            'No equivalen a títulos universitarios acreditados salvo que se indique expresamente.',
            'Manipular la validación de reproducción o falsificar IDs conlleva revocación o suspensión.',
            'Las masterclasses independientes no emiten certificados de curso.',
          ],
        },
        {
          id: 'community-conduct',
          heading: '5. Comunidad y uso aceptable',
          paragraphs: ['Al participar en la comunidad, mensajes o grupos, te comprometes a no:'],
          bullets: [
            'Publicar acoso, discurso de odio, spam, malware o enlaces engañosos.',
            'Intentar vulnerar, hacer scraping, ingeniería inversa o evadir controles de seguridad.',
            'Distribuir material protegido sin permiso.',
          ],
        },
        {
          id: 'desktop-license',
          heading: '6. Licencia de la aplicación Desktop',
          paragraphs: [
            'SKILLIQ otorga una licencia personal, no exclusiva, revocable y gratuita para usar SKILLIQ Desktop con fines educativos legales.',
          ],
        },
        {
          id: 'disclaimers',
          heading: '7. Disponibilidad y responsabilidad',
          paragraphs: [
            'SKILLIQ se ofrece «tal cual». No podemos garantizar la disponibilidad continua de servicios externos como YouTube.',
            'En la medida permitida por la ley, SKILLIQ no será responsable por daños indirectos derivados del uso de la plataforma.',
          ],
        },
        {
          id: 'termination-changes',
          heading: '8. Terminación y actualizaciones',
          paragraphs: [
            'Podemos suspender cuentas que infrinjan estos términos. Puedes solicitar la eliminación de tu cuenta en cualquier momento.',
            'El uso continuado tras actualizaciones implica aceptación de los términos revisados.',
          ],
        },
      ],
    },
    cookies: {
      title: 'Política de cookies',
      subtitle:
        'Explicación transparente del uso de almacenamiento local, sesiones, preferencias y cookies de YouTube.',
      effectiveDate: '21 de diciembre de 2026',
      summary:
        'SKILLIQ utiliza almacenamiento esencial para mantener tu sesión, recordar idioma/tema y habilitar el estudio offline. No usamos rastreadores publicitarios.',
      sections: [
        {
          id: 'what-is-storage',
          heading: '1. ¿Qué son las cookies y el almacenamiento local?',
          paragraphs: [
            'Las cookies, localStorage e IndexedDB almacenan pequeños datos en tu dispositivo para recordar tus ajustes y acelerar el acceso incluso sin conexión.',
          ],
        },
        {
          id: 'categories-we-use',
          heading: '2. Categorías que utilizamos',
          paragraphs: ['Clasificamos el almacenamiento estrictamente por función:'],
          bullets: [
            'Autenticación esencial: gestionada por Firebase Authentication para proteger tu sesión.',
            'Preferencias de usuario: tema claro/oscuro, idioma (EN, FR, ES, AR), idiomas de contenido y estado del panel.',
            'Caché offline y rendimiento: catálogo local, progreso pendiente de sincronizar y búsquedas recientes.',
            'Cookies de terceros (YouTube): al reproducir videos, YouTube puede establecer cookies técnicas bajo control de Google.',
          ],
        },
        {
          id: 'no-ad-tracking',
          heading: '3. Sin rastreadores publicitarios',
          paragraphs: [
            'SKILLIQ no incrusta redes publicitarias de terceros ni píxeles de seguimiento comercial.',
          ],
        },
        {
          id: 'managing-cookies',
          heading: '4. Cómo gestionar o borrar datos',
          paragraphs: [
            'Puedes borrar o bloquear cookies en la configuración de tu navegador o en SKILLIQ Desktop. Bloquear el almacenamiento esencial impedirá iniciar sesión.',
          ],
        },
      ],
    },
    accessibility: {
      title: 'Accesibilidad',
      subtitle:
        'Nuestro compromiso para hacer el aprendizaje digital accesible e inclusivo en todos los dispositivos.',
      effectiveDate: '21 de diciembre de 2026',
      summary:
        'SKILLIQ apunta al estándar WCAG 2.1 AA, soporta diseño RTL en árabe, respeta preferencias de movimiento reducido y permite subtítulos en las lecciones.',
      sections: [
        {
          id: 'standards',
          heading: '1. Estándares y enfoque',
          paragraphs: [
            'Diseñamos SKILLIQ con contraste claro, estructura semántica y adaptación responsive en escritorio, tablet y móvil.',
          ],
          bullets: [
            'Color y contraste: temas claro y oscuro equilibrados con etiquetas de texto junto a los colores de estado.',
            'Teclado: menús, modales, búsqueda rápida (Ctrl/Cmd+K), pestañas y formularios operables con teclado.',
            'Multilingüe y RTL: interfaz completa en inglés, francés, español y árabe con dirección RTL nativa.',
            'Movimiento reducido: respetamos prefers-reduced-motion, desactivando el cursor personalizado y animaciones de paralaje.',
            'Video accesible: subtítulos y controles de YouTube disponibles directamente en el reproductor.',
          ],
        },
        {
          id: 'feedback',
          heading: '2. Reportar una barrera de accesibilidad',
          paragraphs: [
            'Si encuentras cualquier dificultad de acceso, escríbenos indicando la URL de la página para priorizar una solución.',
          ],
        },
      ],
    },
  },
};

const AR_COPY: LegalPoliciesUiCopy = {
  legalBadge: 'SKILLIQ القانونية والثقة',
  effectiveLabel: 'سارية من',
  lastUpdatedLabel: 'آخر تحديث',
  onThisPage: 'في هذه الصفحة',
  summaryHeading: 'ملخص مبسط',
  needHelp: 'هل تحتاج مساعدة بشأن الخصوصية أو حذف الحساب أو السياسات؟',
  contactSupport: 'تواصل مع الدعم',
  officialContact: 'البريد الرسمي',
  ariaPolicies: 'الصفحات القانونية والثقة',
  builtByLabel: 'تطوير',
  tabs: {
    privacy: 'سياسة الخصوصية',
    terms: 'شروط الخدمة',
    cookies: 'سياسة ملفات الارتباط',
    accessibility: 'إمكانية الوصول',
    copyright: 'حقوق النشر وإخلاء المسؤولية',
    contact: 'تواصل معنا',
  },
  contactExtras: {
    sendErrorFallback: 'تعذر إرسال رسالتك حالياً.',
    ticketErrorFallback: 'تعذر إرسال تذكرة الدعم.',
    visitorFallback: 'زائر SKILLIQ',
    topicLineLabel: 'الموضوع',
    nameLineLabel: 'الاسم',
    replyEmailLineLabel: 'بريد الرد',
    starterMessage: (policyTitle) =>
      `مرحباً فريق SKILLIQ،\n\nلدي سؤال بخصوص ${policyTitle}: `,
    copyrightStarterMessage:
      'رابط قائمة التشغيل أو الفيديو:\nاسم القناة:\nالإجراء المطلوب (إزالة / تحديث): ',
  },
  docs: {
    privacy: {
      title: 'سياسة الخصوصية',
      subtitle:
        'كيف تجمع منصة SKILLIQ بياناتك الشخصية وتستخدمها وتحميها وتحذفها عبر موقع الويب وتطبيقات سطح المكتب.',
      effectiveDate: '21 ديسمبر 2026',
      summary:
        'نجمع فقط الحد الأدنى من البيانات اللازمة لتشغيل حسابك ومزامنة تقدمك والتحقق من شهاداتك وحماية المنصة. لا نبيع بياناتك الشخصية أبداً ولا نستخدم أدوات تتبع إعلانية متطفلة.',
      sections: [
        {
          id: 'who-we-are',
          heading: '1. من نحن ونطاق السياسة',
          paragraphs: [
            'منصة SKILLIQ (https://skilliq1337.online) هي منصة تعلم رقمي منظمة تحوّل قوائم التشغيل التعليمية المفتوحة والمشاريع التطبيقية والماستركلاس إلى مسارات تعليمية متسلسلة مع تتبع التقدم والملاحظات الذكية وشهادات إتمام موثّقة.',
            'تنطبق سياسة الخصوصية هذه على جميع الزوار والمتعلمين المسجلين وصنّاع المحتوى الشركاء والمشرفين عند استخدام موقع SKILLIQ أو تطبيق سطح المكتب على Windows و macOS و Linux.',
          ],
        },
        {
          id: 'data-we-collect',
          heading: '2. البيانات التي نجمعها',
          paragraphs: ['نحصر جمع البيانات في ما هو ضروري فقط لتشغيل الميزات الأساسية:'],
          bullets: [
            'بيانات الحساب والهوية: الاسم المعروض والبريد الإلكتروني وصورة الملف الشخصي ومعرّف الحساب الفريد عبر Firebase Authentication عند تسجيل الدخول بحساب Google أو البريد الإلكتروني.',
            'سجلات التعلم والتقدم: الدورات المسجل بها، الدروس المكتملة، الأوقات المسجلة، نسب المشاهدة، سلاسل الاستمرارية، نقاط XP، الملاحظات الذكية، المحفوظات وسجلات الشهادات.',
            'محتوى المجتمع والدعم: الرسائل والتفاعلات وأنشطة مجموعات الدراسة التي ترسلها طوعاً، إضافة إلى تذاكر الدعم الفني.',
            'البيانات التقنية والأمنية: نوع الجهاز والمنصة وحالة الاتصال (متصل/غير متصل) وسجلات تشغيل مؤقتة لمنع الإساءة وإصلاح الأعطال وتنظيم معدل الطلبات.',
          ],
        },
        {
          id: 'how-we-use-data',
          heading: '3. كيف نستخدم معلوماتك',
          paragraphs: ['تُعالج بياناتك حصراً لتشغيل SKILLIQ وتحسينها وحمايتها:'],
          bullets: [
            'توثيق حسابك ومزامنة تقدمك التعليمي بين الويب وأجهزة سطح المكتب.',
            'احتساب فتح الدروس المتسلسل ونقاط XP والإنجازات وإصدار شهادات إتمام قابلة للتحقق.',
            'عرض ملخص الملف الشخصي العام والتحقق من الشهادات وفق إعدادات الخصوصية التي تختارها.',
            'الرد على تذاكر الدعم الفني وإشعارات حقوق النشر وطلبات الشراكة وطلبات الخصوصية.',
            'منع الرسائل المزعجة والغش والسحب الآلي والوصول غير المصرح به.',
          ],
        },
        {
          id: 'youtube-api',
          heading: '4. خدمات YouTube API والمحتوى الخارجي',
          paragraphs: [
            'تستخدم SKILLIQ واجهات YouTube Data API الرسمية وYouTube IFrame Player API لعرض بيانات قوائم التشغيل وصور القنوات ونسبة الفضل والإحصاءات العامة (المشاهدات، الإعجابات، التعليقات، المشتركين) ومشغلات الفيديو المدمجة.',
            'عند تشغيل أي درس، قد يعالج YouTube بيانات تشغيل تقنية بموجب سياسة خصوصية Google (https://policies.google.com/privacy) وشروط خدمة YouTube (https://www.youtube.com/t/terms). لا تقوم SKILLIQ أبداً بتحميل أو إعادة استضافة مقاطع YouTube.',
          ],
        },
        {
          id: 'local-offline',
          heading: '5. التخزين بدون إنترنت والذاكرة المؤقتة المحلية',
          paragraphs: [
            'في تطبيق SKILLIQ Desktop والمتصفحات الحديثة، نخزّن محلياً نسخة مؤقتة من الدورات وتفضيلاتك (الوضع الليلي/النهاري واللغة) وسجل البحث الأخير وتحديثات التقدم المسجلة أثناء عدم الاتصال.',
            'عند عودة الاتصال بالإنترنت، تُزامن تحديثات التقدم بأمان مع Firebase Firestore للحفاظ على سلسلتك وإنجازاتك.',
          ],
        },
        {
          id: 'sharing-security',
          heading: '6. المشاركة والتخزين والأمان',
          paragraphs: [
            'نحن لا نبيع أو نؤجر بياناتك الشخصية. نشارك البيانات فقط مع مزودي البنية التحتية الموثوقين لتشغيل المنصة:',
          ],
          bullets: [
            'Google Firebase (Authentication و Cloud Firestore) لتسجيل الدخول الآمن وتخزين البيانات المحمي بقواعد وصول مشددة.',
            'Vercel والاستضافة السحابية لتقديم موقع الويب ونقاط API عبر اتصال HTTPS/TLS مشفر.',
            'الامتثال القانوني: قد نفصح عن معلومات محدودة فقط إذا كان ذلك مطلوباً بموجب القانون.',
          ],
        },
        {
          id: 'retention-rights',
          heading: '7. الاحتفاظ بالبيانات وحقوقك (GDPR / CCPA)',
          paragraphs: [
            'نحتفظ بسجلاتك طالما كان حسابك نشطاً أو بقدر ما يلزم للحفاظ على مصداقية التحقق من الشهادات. يحق لك دائماً:',
          ],
          bullets: [
            'الوصول إلى نسخة من بياناتك الشخصية المرتبطة بحسابك.',
            'تعديل أو تصحيح معلومات ملفك الشخصي من الإعدادات.',
            'طلب الحذف الدائم لحسابك وملاحظاتك وسجلاتك الخاصة.',
            'التحكم في ظهور ملفك الشخصي العام أو إلغاء ظهوره في أي وقت.',
          ],
        },
        {
          id: 'children',
          heading: '8. خصوصية الأطفال',
          paragraphs: [
            'منصة SKILLIQ غير موجهة للأطفال دون سن 13 عاماً (أو السن القانوني للموافقة الرقمية في بلدك). سنقوم بحذف أي بيانات جُمعت دون موافقة لازمة فوراً.',
          ],
        },
        {
          id: 'updates-contact',
          heading: '9. التحديثات والتواصل بشأن الخصوصية',
          paragraphs: [
            'قد نقوم بتحديث سياسة الخصوصية مع تطور المنصة، وسيظهر تاريخ السريان المحدّث أعلى هذه الصفحة.',
            'لممارسة أي من حقوقك، راسلنا عبر support@skilliq1337.online أو استخدم صفحة تواصل معنا.',
          ],
        },
      ],
    },
    terms: {
      title: 'شروط الخدمة',
      subtitle:
        'الشروط المنظمة لاستخدام الدورات والمشاريع والماستركلاس والشهادات والمجتمع وتطبيق سطح المكتب في SKILLIQ.',
      effectiveDate: '21 ديسمبر 2026',
      summary:
        'باستخدامك SKILLIQ، فإنك توافق على احترام صنّاع المحتوى الأصليين، وحماية حسابك، وكسب التقدم والشهادات بنزاهة، والالتزام بقواعد المجتمع.',
      sections: [
        {
          id: 'acceptance',
          heading: '1. قبول الشروط',
          paragraphs: [
            'بدخولك إلى https://skilliq1337.online أو تثبيت تطبيق SKILLIQ Desktop، فإنك توافق على الالتزام بشروط الخدمة هذه وسياسة الخصوصية وسياسة ملفات الارتباط وحقوق النشر.',
            'إذا كنت لا توافق على هذه الشروط، يرجى التوقف عن استخدام المنصة.',
          ],
        },
        {
          id: 'accounts',
          heading: '2. الحسابات والأهلية',
          paragraphs: [
            'يمكنك تصفح الدورات والمشاريع والماستركلاس وصفحات القنوات بدون حساب. إنشاء حساب يفعّل حفظ التقدم والملاحظات الذكية ونقاط XP والشهادات والمجتمع.',
          ],
          bullets: [
            'تقديم معلومات دقيقة والحفاظ على سرية بيانات الدخول الخاصة بك.',
            'أنت مسؤول عن جميع الأنشطة التي تتم من خلال حسابك.',
            'يُحظر مشاركة الحسابات أو بيعها أو انتحال شخصية المتعلمين أو القنوات أو فريق SKILLIQ.',
          ],
        },
        {
          id: 'content-attribution',
          heading: '3. المحتوى التعليمي ونسبة الحقوق',
          paragraphs: [
            'تبقى جميع الدورات والمشاريع والماستركلاس المدمجة ملكية فكرية لأصحابها الأصليين وتُعرض عبر مشغل YouTube الرسمي.',
            'توفّر SKILLIQ التنظيم المنهجي وتتبع التقدم المتسلسل وأدوات الدراسة وشهادات الإتمام الخاصة بالمنصة دون ادعاء ملكية الفيديوهات.',
          ],
        },
        {
          id: 'certificates-integrity',
          heading: '4. نزاهة التعلم والشهادات',
          paragraphs: [
            'تؤكد شهادات SKILLIQ إتمام الحساب لمسار تعليمي منظم وفق قواعد التتبع المعتمدة في المنصة.',
          ],
          bullets: [
            'الشهادات ليست درجات جامعية معتمدة ما لم يُذكر ذلك صراحة.',
            'يُحظر تجاوز التحقق من المشاهدة أو أتمتة إنهاء الدروس أو تزوير معرّفات الشهادات، وقد يؤدي ذلك لإلغاء الشهادة أو تعليق الحساب.',
            'دروس الماستركلاس المستقلة لا تُصدر شهادات دورات.',
          ],
        },
        {
          id: 'community-conduct',
          heading: '5. المجتمع والاستخدام المقبول',
          paragraphs: ['عند المشاركة في المجتمع أو الرسائل المباشرة أو مجموعات الدراسة، توافق على عدم:'],
          bullets: [
            'نشر التحرش أو خطاب الكراهية أو الرسائل المزعجة أو البرمجيات الخبيثة أو الروابط المضللة.',
            'محاولة اختراق المنصة أو سحب البيانات آلياً أو الهندسة العكسية أو تجاوز أنظمة الحماية.',
            'توزيع مواد محمية بحقوق النشر دون إذن.',
          ],
        },
        {
          id: 'desktop-license',
          heading: '6. ترخيص تطبيق سطح المكتب',
          paragraphs: [
            'تمنحك SKILLIQ ترخيصاً شخصياً غير حصري وقابلاً للإلغاء ومجانياً لتثبيت واستخدام تطبيق SKILLIQ Desktop الرسمي لأغراض تعليمية مشروعة.',
          ],
        },
        {
          id: 'disclaimers',
          heading: '7. التوفر وإخلاء المسؤولية',
          paragraphs: [
            'تُقدّم SKILLIQ «كما هي» و«حسب التوفر». لا نضمن استمرارية توفر الخدمات الخارجية مثل تضمين فيديوهات YouTube دون انقطاع.',
            'إلى أقصى حد يسمح به القانون، لا تتحمل SKILLIQ المسؤولية عن أي أضرار غير مباشرة ناتجة عن استخدام المنصة.',
          ],
        },
        {
          id: 'termination-changes',
          heading: '8. الإيقاف والتحديثات',
          paragraphs: [
            'نحتفظ بحق تعليق الحسابات المخالفة لهذه الشروط. يمكنك التوقف عن الاستخدام أو طلب حذف حسابك في أي وقت.',
            'استمرارك في استخدام المنصة بعد أي تحديث يعني موافقتك على النسخة المحدّثة.',
          ],
        },
      ],
    },
    cookies: {
      title: 'سياسة ملفات الارتباط',
      subtitle:
        'توضيح شفاف لكيفية استخدام SKILLIQ للتخزين المحلي ورموز الجلسات والتفضيلات وملفات ارتباط مشغل YouTube.',
      effectiveDate: '21 ديسمبر 2026',
      summary:
        'تستخدم SKILLIQ التخزين الأساسي فقط لإبقائك مسجلاً للدخول وحفظ المظهر واللغة ودعم الدراسة بدون إنترنت، ولا نستخدم ملفات ارتباط إعلانية متتبّعة.',
      sections: [
        {
          id: 'what-is-storage',
          heading: '1. ما هي ملفات الارتباط والتخزين المحلي؟',
          paragraphs: [
            'ملفات الارتباط (Cookies) و localStorage و IndexedDB هي بيانات صغيرة يحفظها المتصفح أو التطبيق لتذكر تفضيلاتك وإبقاء جلستك نشطة وتسريع التصفح بدون إنترنت.',
          ],
        },
        {
          id: 'categories-we-use',
          heading: '2. فئات التخزين التي نستخدمها',
          paragraphs: ['نصنّف التخزين بدقة حسب الغرض:'],
          bullets: [
            'المصادقة والأمان الأساسيان: يديرهما Firebase Authentication للحفاظ على تسجيل دخولك بأمان.',
            'تفضيلات المستخدم: حفظ المظهر (فاتح/داكن)، لغة الواجهة (EN, FR, ES, AR)، لغات المحتوى وحالة القائمة الجانبية.',
            'ذاكرة الأداء والعمل بدون إنترنت: حفظ بيانات الدورات محلياً وتحديثات التقدم المؤقتة وسجل البحث الأخير.',
            'ملفات ارتباط مشغل الفيديو الخارجي: قد يضع YouTube ملفات تقنية للتحكم بالجودة والأمان تحت إدارة Google/YouTube.',
          ],
        },
        {
          id: 'no-ad-tracking',
          heading: '3. لا توجد أدوات تتبع إعلانية',
          paragraphs: [
            'لا تدمج SKILLIQ شبكات إعلانية خارجية أو بكسلات تتبع سلوكية أو سماسرة بيانات.',
          ],
        },
        {
          id: 'managing-cookies',
          heading: '4. كيفية التحكم أو مسح البيانات',
          paragraphs: [
            'يمكنك عرض أو حظر أو مسح ملفات الارتباط والتخزين المحلي في أي وقت عبر إعدادات المتصفح أو تطبيق SKILLIQ Desktop. يرجى ملاحظة أن حظر التخزين الأساسي يمنع تسجيل الدخول ومزامنة التقدم.',
          ],
        },
      ],
    },
    accessibility: {
      title: 'إمكانية الوصول',
      subtitle:
        'التزامنا بجعل التعلم الرقمي المنظم سهلاً وشاملاً لجميع المتعلمين عبر مختلف الأجهزة والتقنيات المساعدة.',
      effectiveDate: '21 ديسمبر 2026',
      summary:
        'تستهدف SKILLIQ معايير التباين وسهولة لوحة المفاتيح WCAG 2.1 AA، وتدعم اتجاه الكتابة من اليمين إلى اليسار (العربية)، وتحترم إعداد تقليل الحركة وتتيح الترجمات داخل الدروس.',
      sections: [
        {
          id: 'standards',
          heading: '1. المعايير ونهج التصميم',
          paragraphs: [
            'نصمم SKILLIQ بوضوح بصري وتباين عالٍ وتجاوب كامل على الحاسوب والجهاز اللوحي والهاتف.',
          ],
          bullets: [
            'الألوان والتباين: ضبط الوضعين الفاتح والداكن لقراءة مريحة مع نصوص واضحة ترافق الألوان.',
            'التنقل بلوحة المفاتيح: القوائم والنوافذ والبحث السريع (Ctrl/Cmd+K) والتبويبات والنماذج تدعم التركيز والتنقل الكامل.',
            'تعدد اللغات ودعم RTL: ترجمة كاملة إلى الإنجليزية والفرنسية والإسبانية والعربية باتجاه RTL أصيل.',
            'تفضيلات الحركة: احترام إعداد prefers-reduced-motion، بما في ذلك إيقاف المؤشر المخصص والحركات التزيينية.',
            'سهولة الوصول للفيديو: دعم الترجمات المصاحبة وأدوات التحكم داخل مشغل YouTube عندما يوفّرها صانع المحتوى.',
          ],
        },
        {
          id: 'feedback',
          heading: '2. الإبلاغ عن عائق في إمكانية الوصول',
          paragraphs: [
            'نعمل باستمرار على تحسين التباين ودعم قارئات الشاشة ولوحة المفاتيح. إذا واجهت أي صعوبة في إحدى الصفحات، راسلنا برابط الصفحة ووصف موجز لنسرع في معالجتها.',
          ],
        },
      ],
    },
  },
};

const LEGAL_COPY_MAP: Record<AppLanguage, LegalPoliciesUiCopy> = {
  en: EN_COPY,
  fr: FR_COPY,
  es: ES_COPY,
  ar: AR_COPY,
};

export function getLegalPoliciesCopy(language: AppLanguage): LegalPoliciesUiCopy {
  return LEGAL_COPY_MAP[language] || EN_COPY;
}
