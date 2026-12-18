/**
 * Chrome on Android has a Contact Picker (`navigator.contacts`): the browser
 * shows its own chooser and hands back only what the user selected. Nowhere
 * else has it, and `capabilities.deviceContacts` says whether this browser does.
 */
export interface PickedContact {
  name: string;
  phone: string;
  email: string;
}

export async function pickWebContact(): Promise<PickedContact | null> {
  const picker = (navigator as any)?.contacts;
  if (!picker?.select) throw new Error('This browser cannot open your contacts.');
  const [chosen] = await picker.select(['name', 'tel', 'email'], { multiple: false });
  if (!chosen) return null;
  return {
    name: chosen.name?.[0] ?? '',
    phone: chosen.tel?.[0] ?? '',
    email: chosen.email?.[0] ?? '',
  };
}
