import { Slot } from '../Slot';
import { SEL } from '../selectors';
import { useFeature, useMPlusPillVisible } from '../settings/store';
import { SettingsButtonInner, useHamburgerMenuSettingsItem } from '../settings/Settings';
import { PrivacyShieldButtonInner, usePrivacyShieldShortcut } from './PrivacyShield';
import { ProButtonInner } from '../pro/ProWorkspace';

/**
 * Consolidates the top-right header pills (ProText Settings, Privacy Shield, Group Messages)
 * into a single Shadow DOM Slot so Google's header mounts 1 ShadowRoot and 1 MutationObserver instead of 3.
 */
export function TopHeaderBar({ loaded }: { loaded: boolean }) {
  const mPlusPillVisible = useMPlusPillVisible();
  const privacyEnabled = useFeature('privacyShield');
  const proEnabled = useFeature('proCampaigns');

  useHamburgerMenuSettingsItem();
  usePrivacyShieldShortcut(privacyEnabled);

  const showPro = loaded && proEnabled;
  if (!mPlusPillVisible && !privacyEnabled && !showPro) return null;

  return (
    <Slot
      anchor={SEL.accountSwitcher}
      position="before"
      id="header-toolbar"
      hostStyle="display:inline-flex;align-items:center;margin-right:6px;flex-shrink:0;"
    >
      <div className="inline-flex items-center gap-1.5 flex-nowrap whitespace-nowrap [&_button]:whitespace-nowrap [&_button]:shrink-0 font-sans">
        {mPlusPillVisible && (
          <div className="mr-0.5 shrink-0">
            <SettingsButtonInner />
          </div>
        )}
        {privacyEnabled && <PrivacyShieldButtonInner />}
        {showPro && <ProButtonInner />}
      </div>
    </Slot>
  );
}
