/**
 * Print the GD application, or save it as a PDF.
 *
 * Android and iOS go through `expo-print`, as before. In a browser the same
 * HTML is loaded into a hidden iframe and that frame is printed, so the user's
 * own page is never printed with it and the print dialog's "Save as PDF" gives
 * them the file. The HTML is the same document `buildGdHtml` makes for the
 * phone: self-contained, with its own `@page` and font rules.
 */
import { Platform } from 'react-native';
import * as Print from 'expo-print';

export async function printHtml(html: string): Promise<void> {
  if (Platform.OS !== 'web') {
    await Print.printAsync({ html });
    return;
  }

  await new Promise<void>((resolve, reject) => {
    const frame = document.createElement('iframe');
    frame.setAttribute('aria-hidden', 'true');
    frame.style.cssText =
      'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden';
    const cleanup = () => setTimeout(() => frame.remove(), 1000);

    frame.onload = () => {
      const win = frame.contentWindow;
      if (!win) {
        cleanup();
        reject(new Error('The browser would not open the print view.'));
        return;
      }
      // Fonts must be in before the dialog opens or the Bangla text prints in a
      // fallback face.
      const fonts = (win.document as any).fonts?.ready ?? Promise.resolve();
      fonts.then(() => {
        try {
          win.focus();
          win.print();
          resolve();
        } catch (e) {
          reject(e);
        } finally {
          cleanup();
        }
      });
    };
    frame.srcdoc = html;
    document.body.appendChild(frame);
  });
}
