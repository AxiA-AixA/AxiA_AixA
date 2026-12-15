// Small line icons for the sidebar (16 px, currentColor).
const I = (d) => function Icon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{d}</svg>
  );
};
// Minimal and symmetric left to right, like the symbol: squares, centres and straight lines.
// The map (and its 2D view): a centre linked to four corners.
export const MapIcon = I(<><circle cx="8" cy="8" r="1.6" /><circle cx="3" cy="3" r="1" /><circle cx="13" cy="3" r="1" /><circle cx="3" cy="13" r="1" /><circle cx="13" cy="13" r="1" /><path d="M3.8 3.8 6.8 6.8M12.2 3.8 9.2 6.8M3.8 12.2 6.8 9.2M12.2 12.2 9.2 9.2" /></>);
// The 3D view: the same map seen at an angle (the far corners closer together).
export const SpaceIcon = I(<><circle cx="8" cy="9" r="1.6" /><circle cx="5" cy="4.5" r="1" /><circle cx="11" cy="4.5" r="1" /><circle cx="2" cy="13" r="1" /><circle cx="14" cy="13" r="1" /><path d="M5.6 5.4 7.1 7.6M10.4 5.4 8.9 7.6M2.8 12.3 6.7 9.9M13.2 12.3 9.3 9.9" /></>);
export const ProjectsIcon = I(<><rect x="2.5" y="5.5" width="11" height="8" rx=".5" /><path d="M4.5 3.5h7" /></>);
export const LibraryIcon = I(<><rect x="2.5" y="2.5" width="11" height="11" rx=".5" /><path d="M2.5 13.5 8 8l5.5 5.5" /></>);
export const AboutIcon = I(<><circle cx="8" cy="8" r="6" /><path d="M8 7.5V11M8 5h.01" /></>);
export const SearchIcon = I(<><circle cx="7" cy="7" r="4.5" /><path d="m10.5 10.5 3 3" /></>);
export const FeedbackIcon = I(<path d="M3 3.5h10a1 1 0 0 1 1 1v6a1 1 0 0 1-1 1H7l-3 2.5v-2.5H3a1 1 0 0 1-1-1v-6a1 1 0 0 1 1-1Z" />);
export const SettingsIcon = I(<><path d="M2 5h12M2 11h12" /><circle cx="8" cy="5" r="1.6" fill="var(--white)" /><circle cx="8" cy="11" r="1.6" fill="var(--white)" /></>);
export const PlusIcon = I(<path d="M8 3v10M3 8h10" />);
export const GridIcon = I(<><rect x="2.5" y="2.5" width="4.5" height="4.5" rx=".5" /><rect x="9" y="2.5" width="4.5" height="4.5" rx=".5" /><rect x="2.5" y="9" width="4.5" height="4.5" rx=".5" /><rect x="9" y="9" width="4.5" height="4.5" rx=".5" /></>);
// Someone not signed in: head and shoulders in line, the whole figure (not the face) centred (y 3.5–16.5).
export function ProfileIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" aria-hidden="true"><circle cx="10" cy="6.6" r="3.1" /><path d="M4.3 16.5a5.7 5.7 0 0 1 11.4 0" /></svg>
  );
}
export const LogInIcon = I(<><path d="M9 2.5h3.5a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H9" /><path d="M2.5 8h7.5M7.5 5.5 10 8l-2.5 2.5" /></>);
export const ChevronIcon = I(<path d="m4.5 6.5 3.5 3.5 3.5-3.5" />);
