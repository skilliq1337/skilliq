import type { AppLanguage } from './types.ts';

export interface CertificateLocaleStrings {
  heading: string;
  subheading: string;
  presentedTo: string;
  completedWithCount: (count: number) => string;
  completedFallback: string;
  creatorRole: string;
  academyName: string;
  academyRole: string;
  verifiedSealLabel: string;
  previewBadge: string;
  revokedStamp: string;
  dateLocale: string;
  projectEyebrow: string;
  projectHeading: string;
  projectSubheading: string;
  projectPresentedTo: string;
  projectCompletedWithCount: (count: number) => string;
  projectCompletedFallback: string;
  dateColumnLabel: string;
  creatorSignatureLabel: string;
}

export const CERTIFICATE_LOCALE_STRINGS: Record<AppLanguage, CertificateLocaleStrings> = {
  en: {
    heading: 'CERTIFICATE',
    subheading: 'OF ACHIEVEMENT',
    presentedTo: 'Proudly presented to',
    completedWithCount: (n) =>
      `For successfully completing all ${n} sequential lessons in the structured playlist`,
    completedFallback:
      'For successfully completing all sequential lessons and milestones in the structured playlist',
    creatorRole: 'YouTube Creator',
    academyName: 'SKILLIQ School',
    academyRole: 'Completion Date & ID',
    verifiedSealLabel: 'SKILLIQ VERIFIED',
    previewBadge: 'Preview Mockup',
    revokedStamp: 'REVOKED',
    dateLocale: 'en-US',
    projectEyebrow: 'PRACTICE PROJECT',
    projectHeading: 'CERTIFICATE',
    projectSubheading: 'OF COMPLETION',
    projectPresentedTo: 'THIS CERTIFICATE IS PROUDLY PRESENTED TO',
    projectCompletedWithCount: (n) =>
      `For completing all ${n} hands-on practice videos and practical project milestones`,
    projectCompletedFallback:
      'For completing all hands-on practice videos and practical project milestones',
    dateColumnLabel: 'DATE',
    creatorSignatureLabel: 'CREATOR SIGNATURE',
  },
  fr: {
    heading: 'CERTIFICAT',
    subheading: 'DE RÉUSSITE',
    presentedTo: 'Décerné avec fierté à',
    completedWithCount: (n) =>
      `Pour avoir complété avec succès les ${n} leçons séquentielles de la formation`,
    completedFallback:
      'Pour avoir complété avec succès l’ensemble des leçons séquentielles du parcours',
    creatorRole: 'Créateur YouTube',
    academyName: 'SKILLIQ School',
    academyRole: 'Date & Identifiant',
    verifiedSealLabel: 'CERTIFIÉ SKILLIQ',
    previewBadge: 'Modèle d’aperçu',
    revokedStamp: 'RÉVOQUÉ',
    dateLocale: 'fr-FR',
    projectEyebrow: 'PROJET PRATIQUE',
    projectHeading: 'CERTIFICAT',
    projectSubheading: 'DE RÉALISATION',
    projectPresentedTo: 'CE CERTIFICAT EST FIÈREMENT DÉCERNÉ À',
    projectCompletedWithCount: (n) =>
      `Pour avoir complété les ${n} vidéos pratiques et l’ensemble des réalisations du projet`,
    projectCompletedFallback:
      'Pour avoir complété toutes les vidéos pratiques et réalisations de ce projet',
    dateColumnLabel: 'DATE',
    creatorSignatureLabel: 'SIGNATURE DU CRÉATEUR',
  },
  es: {
    heading: 'CERTIFICADO',
    subheading: 'DE LOGRO',
    presentedTo: 'Otorgado con orgullo a',
    completedWithCount: (n) =>
      `Por completar con éxito las ${n} lecciones secuenciales de la ruta de aprendizaje`,
    completedFallback:
      'Por completar con éxito todas las lecciones secuenciales de la ruta de aprendizaje',
    creatorRole: 'Creador de YouTube',
    academyName: 'SKILLIQ School',
    academyRole: 'Fecha e Identificador',
    verifiedSealLabel: 'VERIFICADO SKILLIQ',
    previewBadge: 'Vista previa',
    revokedStamp: 'REVOCADO',
    dateLocale: 'es-ES',
    projectEyebrow: 'PROYECTO PRÁCTICO',
    projectHeading: 'CERTIFICADO',
    projectSubheading: 'DE FINALIZACIÓN',
    projectPresentedTo: 'ESTE CERTIFICADO SE OTORGA CON ORGULLO A',
    projectCompletedWithCount: (n) =>
      `Por completar todos los ${n} videos prácticos y entregables del proyecto aplicado`,
    projectCompletedFallback:
      'Por completar todos los videos prácticos y entregables de este proyecto aplicado',
    dateColumnLabel: 'FECHA',
    creatorSignatureLabel: 'FIRMA DEL CREADOR',
  },
  ar: {
    heading: 'شهادة',
    subheading: 'إتمام وتفوّق',
    presentedTo: 'تُمنح بكل فخر وتقدير إلى',
    completedWithCount: (n) =>
      `لإتمامه بنجاح جميع الدروس المتسلسلة (${n} درساً) في المسار التعليمي المنظّم`,
    completedFallback:
      'لإتمامه بنجاح جميع الدروس المتسلسلة ومتطلبات المسار التعليمي المنظّم',
    creatorRole: 'منشئ المحتوى',
    academyName: 'مدرسة SKILLIQ',
    academyRole: 'التاريخ ورقم الشهادة',
    verifiedSealLabel: 'موثّق SKILLIQ',
    previewBadge: 'نموذج معاينة',
    revokedStamp: 'ملغاة',
    dateLocale: 'ar-MA',
    projectEyebrow: 'مشروع تطبيقي',
    projectHeading: 'شهادة',
    projectSubheading: 'إنجاز مشروع عملي',
    projectPresentedTo: 'تُقدَّم هذه الشهادة بكل فخر إلى',
    projectCompletedWithCount: (n) =>
      `لإتمام جميع مقاطع التطبيق العملي (${n} فيديو) وإنجاز متطلبات المشروع بنجاح`,
    projectCompletedFallback:
      'لإتمام جميع مقاطع التطبيق العملي وإنجاز متطلبات المشروع التطبيقي بنجاح',
    dateColumnLabel: 'التاريخ',
    creatorSignatureLabel: 'توقيع المُدرّب',
  },
};
