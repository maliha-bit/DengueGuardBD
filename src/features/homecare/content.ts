/**
 * Home-care guide content (UC15). Text lives in the locale files under `homeCare.sections`;
 * this file only lists which items each section shows and when it was last reviewed.
 */
import { Ban, Droplets, HeartHandshake, Pill, Siren, type LucideIcon } from 'lucide-react';
import type { Disease } from '@/api/types';

export type HomeCareSectionKey = 'hydration' | 'fever' | 'avoid' | 'warning' | 'recovery';

export interface HomeCareSection {
  key: HomeCareSectionKey;
  icon: LucideIcon;
  tone: 'light' | 'danger' | 'lime';
  items: readonly string[];
  /** yyyy-mm-dd: date the section was last checked against DGHS / WHO guidance. */
  reviewedOn: string;
}

export const DENGUE_HOME_CARE_SECTIONS = [
  {
    key: 'hydration',
    icon: Droplets,
    tone: 'lime',
    items: ['ors', 'water', 'coconut', 'soup', 'juice'],
    reviewedOn: '2026-10-15',
  },
  {
    key: 'fever',
    icon: Pill,
    tone: 'light',
    items: ['paracetamol', 'dose', 'sponge', 'rest'],
    reviewedOn: '2026-10-15',
  },
  {
    key: 'avoid',
    icon: Ban,
    tone: 'danger',
    items: ['ibuprofen', 'aspirin', 'otherNsaids', 'injections'],
    reviewedOn: '2026-10-15',
  },
  {
    key: 'warning',
    icon: Siren,
    tone: 'light',
    items: ['bellyPain', 'vomiting', 'bleeding', 'drowsiness', 'coldSkin', 'lowUrine'],
    reviewedOn: '2026-10-15',
  },
  {
    key: 'recovery',
    icon: HeartHandshake,
    tone: 'light',
    items: ['noFever', 'appetite', 'urine', 'energy'],
    reviewedOn: '2026-10-15',
  },
] as const satisfies readonly HomeCareSection[];

export const CHIKUNGUNYA_HOME_CARE_SECTIONS = [
  {
    key: 'hydration',
    icon: Droplets,
    tone: 'lime',
    items: ['ors', 'water', 'coconut', 'juice'],
    reviewedOn: '2026-10-15',
  },
  {
    key: 'fever',
    icon: Pill,
    tone: 'light',
    items: ['paracetamol', 'rest', 'compress'],
    reviewedOn: '2026-10-15',
  },
  {
    key: 'avoid',
    icon: Ban,
    tone: 'danger',
    items: ['ibuprofen', 'aspirin', 'otherNsaids'],
    reviewedOn: '2026-10-15',
  },
  {
    key: 'warning',
    icon: Siren,
    tone: 'light',
    items: ['highFever', 'severeJointPain', 'rash', 'confusion'],
    reviewedOn: '2026-10-15',
  },
  {
    key: 'recovery',
    icon: HeartHandshake,
    tone: 'light',
    items: ['noFever', 'jointsEasing', 'energy'],
    reviewedOn: '2026-10-15',
  },
] as const satisfies readonly HomeCareSection[];

export const MALARIA_HOME_CARE_SECTIONS = [
  {
    key: 'hydration',
    icon: Droplets,
    tone: 'lime',
    items: ['ors', 'water', 'juice', 'soup'],
    reviewedOn: '2026-10-15',
  },
  {
    key: 'fever',
    icon: Pill,
    tone: 'light',
    items: ['paracetamol', 'fullCourse', 'sponge', 'rest'],
    reviewedOn: '2026-10-15',
  },
  {
    key: 'avoid',
    icon: Ban,
    tone: 'danger',
    items: ['stoppingEarly', 'selfMedicating', 'unprescribedInjections'],
    reviewedOn: '2026-10-15',
  },
  {
    key: 'warning',
    icon: Siren,
    tone: 'light',
    items: ['chillsAndHighFever', 'confusion', 'veryLittleUrine', 'recentTravel'],
    reviewedOn: '2026-10-15',
  },
  {
    key: 'recovery',
    icon: HeartHandshake,
    tone: 'light',
    items: ['noFever', 'appetite', 'energy'],
    reviewedOn: '2026-10-15',
  },
] as const satisfies readonly HomeCareSection[];

export const HOME_CARE_SECTIONS_BY_DISEASE: Record<Disease, readonly HomeCareSection[]> = {
  dengue: DENGUE_HOME_CARE_SECTIONS,
  chikungunya: CHIKUNGUNYA_HOME_CARE_SECTIONS,
  malaria: MALARIA_HOME_CARE_SECTIONS,
};

/** Prevention checklist item ids (text in `homeCare.checklist.items`). */
export const CHECKLIST_ITEMS = [
  'standingWater',
  'coverContainers',
  'scrubContainers',
  'clearDrains',
  'nets',
  'repellent',
  'sleeves',
  'screens',
] as const;

export type ChecklistItem = (typeof CHECKLIST_ITEMS)[number];
