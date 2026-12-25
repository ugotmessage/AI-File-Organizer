#import <AppKit/AppKit.h>
#import <QuickLookUI/QuickLookUI.h>
#include <string.h>

// The main WebView owns selection and keyboard input. The floating panel
// displays only the current synthetic file and never becomes the key window.
@interface AIFOPreviewPanel : NSPanel
@end
@implementation AIFOPreviewPanel
- (BOOL)canBecomeKeyWindow { return NO; }
- (BOOL)canBecomeMainWindow { return NO; }
@end

static AIFOPreviewPanel *panel;
static QLPreviewView *preview;

static void closePreview(void) {
    if (preview) {
        [preview close];
        preview = nil;
    }
    if (panel) {
        [panel orderOut:nil];
        [panel close];
        panel = nil;
    }
}

// Called only on the AppKit main thread. NULL closes. Nonzero means the
// request was accepted, not that the asynchronous Quick Look render succeeded.
int aifo_preview(const char *path) {
    if (![NSThread isMainThread]) return 0;
    @autoreleasepool {
        if (path == NULL) {
            closePreview();
            return 1;
        }
        NSString *filePath = [[NSFileManager defaultManager]
            stringWithFileSystemRepresentation:path length:strlen(path)];
        if (filePath == nil) {
            closePreview();
            return 0;
        }
        NSURL *url = [NSURL fileURLWithPath:filePath isDirectory:NO];
        if (!panel) {
            NSRect frame = NSMakeRect(0, 0, 640, 520);
            panel = [[AIFOPreviewPanel alloc] initWithContentRect:frame
                styleMask:NSWindowStyleMaskTitled | NSWindowStyleMaskResizable |
                          NSWindowStyleMaskNonactivatingPanel
                backing:NSBackingStoreBuffered defer:NO];
            if (!panel) return 0;
            [panel setReleasedWhenClosed:NO];
            [panel setFloatingPanel:YES];
            [panel setHidesOnDeactivate:YES];
            [panel setBecomesKeyOnlyIfNeeded:YES];
            preview = [[QLPreviewView alloc] initWithFrame:[[panel contentView] bounds]];
            if (!preview) {
                closePreview();
                return 0;
            }
            [preview setShouldCloseWithWindow:NO];
            [preview setAutostarts:YES];
            [preview setAutoresizingMask:NSViewWidthSizable | NSViewHeightSizable];
            [[panel contentView] addSubview:preview];
            [panel center];
            // Prefer the right side of the current screen, keeping the main
            // file list visible when screen space permits.
            NSScreen *screen = [[NSApp keyWindow] screen] ?: [NSScreen mainScreen];
            if (screen) {
                NSRect available = [screen visibleFrame];
                NSRect actual = [panel frame];
                [panel setFrameOrigin:NSMakePoint(
                    MAX(NSMinX(available), NSMaxX(available)-NSWidth(actual)-24),
                    MAX(NSMinY(available), NSMaxY(available)-NSHeight(actual)-48))];
            }
        }
        [panel setTitle:[NSString stringWithFormat:@"%@ — Quick Look (Esc in app)",
                         [url lastPathComponent]]];
        [preview setPreviewItem:url];
        [panel orderFront:nil]; // Deliberately not makeKeyAndOrderFront.
        return 1;
    }
}
