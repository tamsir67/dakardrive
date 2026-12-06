import { useEffect, type ReactNode } from 'react';
import { COMPANY } from '../components/Layout';
import { Alert } from '../components/ui';
import { useApp } from '../lib/app-context';

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="scroll-mt-24 space-y-3">
      <h2 id={`${id}-title`} className="text-2xl font-semibold text-ink">{title}</h2>
      <div className="space-y-3 text-sm leading-relaxed text-slate-700 [&_h3]:pt-2 [&_h3]:text-base [&_h3]:font-semibold [&_h3]:text-slate-900 [&_li]:ml-5 [&_li]:list-disc">{children}</div>
    </section>
  );
}

/** Mentions légales, CGU et politique de confidentialité (résumé). Textes complets dans docs/legal. */
export default function LegalPage() {
  const { config } = useApp();
  const s = config?.settings;

  useEffect(() => {
    const id = window.location.hash.slice(1);
    if (id) requestAnimationFrame(() => document.getElementById(id)?.scrollIntoView());
  }, []);

  return (
    <div className="mx-auto max-w-3xl space-y-10 px-4 py-10 sm:px-6">
      <div>
        <h1 className="text-2xl font-extrabold text-ink sm:text-3xl">Informations légales</h1>
        <nav aria-label="Sommaire" className="mt-3 flex flex-wrap gap-4 text-sm">
          <a href="#mentions" className="text-brand-700 underline">Mentions légales</a>
          <a href="#cgu" className="text-brand-700 underline">Conditions générales</a>
          <a href="#confidentialite" className="text-brand-700 underline">Confidentialité</a>
        </nav>
      </div>
      <Alert tone="warning" title="Document provisoire">
        Ces textes sont des modèles qui doivent être validés par un avocat inscrit au Barreau du Sénégal avant la mise en production. Les éléments entre crochets sont à compléter.
      </Alert>

      <Section id="mentions" title="Mentions légales">
        <p>Éditeur : {COMPANY.name}, [forme sociale] au capital de [montant] FCFA, RCCM Dakar n° [ ], NINEA [ ], siège : {COMPANY.address}.</p>
        <p>Contact : <a className="underline" href={`tel:${COMPANY.phone}`}>{COMPANY.phoneDisplay}</a> · <a className="underline" href={`mailto:${COMPANY.email}`}>{COMPANY.email}</a>. Directeur de la publication : [nom].</p>
        <p>Hébergement : [hébergeur, adresse]. Les prix sont exprimés en francs CFA (XOF), toutes taxes comprises.</p>
      </Section>

      <Section id="cgu" title="Conditions générales (résumé)">
        <h3>Rôle de DakarDrive</h3>
        <p>DakarDrive est une plateforme d'intermédiation entre propriétaires (particuliers ou agences) et locataires. Le contrat de location est conclu entre eux ; DakarDrive vérifie les identités, fait inspecter les véhicules, encaisse les paiements et arbitre les litiges.</p>
        <h3>Conditions pour louer</h3>
        <ul>
          <li>Être majeur, titulaire d'un permis de conduire valide (sauf location avec chauffeur) et d'une pièce d'identité (CNI ou passeport).</li>
          <li>Les pièces sont vérifiées par notre équipe avant la première remise des clés.</li>
          <li>Sortie du territoire sénégalais interdite sans accord écrit. Une alerte est déclenchée à l'approche des postes frontières.</li>
        </ul>
        <h3>Prix et paiement</h3>
        <ul>
          <li>Le prix affiché est calculé par DakarDrive et comprend la location et les options choisies.</li>
          <li>Acompte de {s?.advancePct ?? 30} % à la réservation, solde au plus tard {s?.balanceDueHoursBeforeStart ?? 48} h avant le départ. Paiement complet si le départ a lieu dans moins de {s?.balanceDueHoursBeforeStart ?? 48} h.</li>
          <li>Moyens acceptés : Wave, Orange Money, carte bancaire, virement ; espèces dans la limite de {(s?.cashPaymentCapFcfa ?? 300_000).toLocaleString('fr-FR')} FCFA.</li>
          <li>Commission DakarDrive : {s?.commissionRatePct ?? 17.5} % du prix de location, à la charge du propriétaire.</li>
        </ul>
        <h3>Caution</h3>
        <p>La caution est restituée {s?.depositHoldHoursAfterCheckout ?? 72} h après la restitution du véhicule, sauf litige ouvert dans ce délai. Toute retenue est motivée par les états des lieux (photos, kilométrage, carburant) signés par les deux parties.</p>
        <h3>Annulation</h3>
        <ul>
          <li>Gratuite jusqu'à 48 h avant le départ : remboursement intégral.</li>
          <li>Moins de 48 h avant le départ : 50 % du montant payé est retenu.</li>
          <li>Annulation par le propriétaire : remboursement intégral du locataire.</li>
        </ul>
        <h3>Litiges</h3>
        <p>Un litige peut être ouvert pendant la location ou dans les {s?.disputeWindowHours ?? 72} h suivant la restitution. DakarDrive rend une décision motivée ; les parties conservent leurs recours devant les juridictions de Dakar.</p>
      </Section>

      <Section id="confidentialite" title="Politique de confidentialité">
        <p>Cadre : loi n° 2008-12 du 25 janvier 2008 sur la protection des données à caractère personnel et son décret d'application. Les traitements sont déclarés auprès de la Commission de protection des données personnelles (CDP). Version {config?.privacyPolicyVersion ?? '2026-11'}.</p>
        <h3>Données traitées et finalités</h3>
        <ul>
          <li>Identité et contact (nom, téléphone, e-mail, pièces) : gestion du compte, vérification, prévention de la fraude.</li>
          <li>Réservations et paiements : exécution du contrat et obligations comptables. Nous ne conservons aucun numéro de carte.</li>
          <li>Géolocalisation du véhicule : sécurité du véhicule et respect des zones autorisées. Visible uniquement par le propriétaire et DakarDrive, jamais publiée.</li>
          <li>Photos et signatures des états des lieux : preuve en cas de litige.</li>
        </ul>
        <h3>Conservation</h3>
        <p>Données de compte : jusqu'à la suppression du compte. Pièces comptables : durée légale. Positions GPS : [durée à définir avec la CDP].</p>
        <h3>Vos droits</h3>
        <p>Vous disposez des droits d'accès, de rectification, d'opposition et de suppression. Depuis « Mon espace › Profil et données », vous pouvez télécharger vos données et supprimer votre compte. Contact : <a className="underline" href={`mailto:${COMPANY.email}`}>{COMPANY.email}</a>. Vous pouvez aussi saisir la CDP.</p>
        <p>Cookies : un seul cookie technique (session sécurisée), sans publicité ni traceur tiers.</p>
      </Section>
    </div>
  );
}
