/**
 * Native stub: the redesign's page header is web-only (`PageHeader.web.tsx`),
 * and screens only render it on wide web screens. Native keeps each screen's
 * own header.
 */
import type React from 'react';
import type { Ionicons } from '@expo/vector-icons';

export interface PageAction {
  label: string;
  onPress: () => void;
  icon?: React.ComponentProps<typeof Ionicons>['name'];
  kind?: 'primary' | 'secondary' | 'danger';
  disabled?: boolean;
}

export interface PageHeaderProps {
  section?: string;
  index?: string;
  title: string;
  accent?: string;
  lede?: React.ReactNode;
  onBack?: () => void;
  backLabel?: string;
  actions?: PageAction[];
  compact?: boolean;
}

export const PageHeader: React.FC<PageHeaderProps> = () => null;

export default PageHeader;
