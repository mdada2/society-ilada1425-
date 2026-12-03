import { Capacitor } from '@capacitor/core';
import { Filesystem, Directory } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { showAppToast } from './toastBus';

/**
 * Downloads a blob as a file with proper Unicode filename support
 * Works on both web and Android native
 */
export const downloadBlob = async (blob: Blob, filename: string) => {
    // Check if running on native platform (Android/iOS)
    if (Capacitor.isNativePlatform()) {
        try {
            // Convert blob to base64
            const reader = new FileReader();
            reader.readAsDataURL(blob);

            await new Promise((resolve, reject) => {
                reader.onloadend = async () => {
                    try {
                        const base64Data = (reader.result as string).split(',')[1];

                        // Write file to Cache directory (no permissions needed)
                        const result = await Filesystem.writeFile({
                            path: filename,
                            data: base64Data,
                            directory: Directory.Cache,
                            recursive: true
                        });

                        console.log('File saved:', result.uri);

                        // Show share dialog so user can save to Downloads or share
                        await Share.share({
                            title: 'Export File',
                            text: `${filename} exported successfully`,
                            url: result.uri,
                            dialogTitle: 'Save or Share File'
                        });

                        showAppToast(`फाईल शेअर / सेव्हसाठी तयार: ${filename}`, 'success', 'एक्सपोर्ट पूर्ण');
                        resolve(result);
                    } catch (error) {
                        console.error('Error saving file:', error);
                        reject(error);
                    }
                };
                reader.onerror = reject;
            });
        } catch (error) {
            console.error('Native download failed:', error);
            showAppToast('Export अयशस्वी झाले. कृपया परवानगी (Permissions) तपासा.', 'error', 'एक्सपोर्ट त्रुटी');
        }
    } else {
        try {
            // Web browser - use standard download
            const url = URL.createObjectURL(blob);
            const link = document.createElement('a');
            link.href = url;
            link.download = filename;
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);
            URL.revokeObjectURL(url);
            showAppToast(`फाईल डाउनलोड झाली: ${filename}`, 'success', 'डाउनलोड पूर्ण');
        } catch (error) {
            console.error('Web download failed:', error);
            showAppToast('डाउनलोड अयशस्वी झाले.', 'error', 'डाउनलोड त्रुटी');
        }
    }
};
