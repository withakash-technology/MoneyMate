import React from 'react';
import RemindersSection from './RemindersSection';
import SecuritySection from './SecuritySection';
import SmsSection from './SmsSection';

// Settings sections other features contribute. Each receives the page's
// { Section, Row, RowToggle } building blocks as props and renders one
// <Section>. Each feature owns its component file; do not edit this list.
export const SETTINGS_SECTIONS = [RemindersSection, SecuritySection, SmsSection];

export const FeatureSettingsSections = (props) => (
  <>
    {SETTINGS_SECTIONS.map((SectionComp, i) => (
      <SectionComp key={i} {...props} />
    ))}
  </>
);
