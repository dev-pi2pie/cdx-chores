// In an Apple Terminal tab, build with clang -fobjc-arc -framework Foundation
// -framework Carbon apple-terminal-background.m -o /tmp/apple-terminal-background
// and run the binary with stderr attached to the calling terminal.
#import <Carbon/Carbon.h>
#import <Foundation/Foundation.h>
#include <unistd.h>

typedef NSAppleEventDescriptor Descriptor;

static Descriptor *getData(Descriptor *target, Descriptor *object) {
    Descriptor *event = [Descriptor appleEventWithEventClass:kAECoreSuite eventID:kAEGetData
                                            targetDescriptor:target returnID:kAutoGenerateReturnID
                                               transactionID:kAnyTransactionID];
    [event setParamDescriptor:object forKeyword:keyDirectObject];
    NSAppleEventSendOptions options = kAEWaitReply | kAENeverInteract | kAEDoNotPromptForUserConsent;
    Descriptor *reply = [event sendEventWithOptions:options timeout:1.5 error:NULL];
    if ([reply paramDescriptorForKeyword:keyErrorNumber].int32Value != 0) return nil;
    return [reply paramDescriptorForKeyword:keyDirectObject];
}

static Descriptor *objectSpecifier(OSType kind, Descriptor *container, OSType form, Descriptor *key) {
    Descriptor *record = [Descriptor recordDescriptor];
    [record setDescriptor:[Descriptor descriptorWithTypeCode:kind] forKeyword:keyAEDesiredClass];
    [record setDescriptor:container ?: [Descriptor nullDescriptor] forKeyword:keyAEContainer];
    [record setDescriptor:[Descriptor descriptorWithEnumCode:form] forKeyword:keyAEKeyForm];
    [record setDescriptor:key forKeyword:keyAEKeyData];
    return [record coerceToDescriptorType:typeObjectSpecifier];
}

static Descriptor *allObjects(OSType kind, Descriptor *container) {
    OSType ordinal = kAEAll;
    Descriptor *all = [Descriptor descriptorWithDescriptorType:typeAbsoluteOrdinal
                                                         bytes:&ordinal length:sizeof ordinal];
    return objectSpecifier(kind, container, formAbsolutePosition, all);
}

static Descriptor *property(OSType code, Descriptor *container) {
    return objectSpecifier(typeProperty, container, formPropertyID, [Descriptor descriptorWithTypeCode:code]);
}

static NSArray *rgb(Descriptor *value) {
    if (value.descriptorType == typeRGBColor && value.data.length == sizeof(RGBColor)) {
        RGBColor color;
        [value.data getBytes:&color length:sizeof color];
        return @[@(color.red), @(color.green), @(color.blue)];
    }
    if (value.descriptorType != typeAEList || value.numberOfItems != 3) return nil;
    return @[@([value descriptorAtIndex:1].int32Value), @([value descriptorAtIndex:2].int32Value),
             @([value descriptorAtIndex:3].int32Value)];
}

static NSDictionary *readTab(void) {
    const char *tty = ttyname(STDERR_FILENO);
    if (!tty) return @{@"status": @"no-tty"};
    NSString *device = [NSString stringWithUTF8String:tty];
    Descriptor *target = [Descriptor descriptorWithBundleIdentifier:@"com.apple.Terminal"];
    OSStatus access = AEDeterminePermissionToAutomateTarget(target.aeDesc, kAECoreSuite, kAEGetData, false);
    if (access != noErr) return @{@"status": @"preflight", @"code": @(access)};

    Descriptor *windows = getData(target, allObjects(cWindow, nil));
    if (!windows) return @{@"status": @"windows-unavailable"};
    Descriptor *matched = nil;
    for (NSInteger i = 1; i <= windows.numberOfItems; i++) {
        Descriptor *tabs = getData(target, allObjects('ttab', [windows descriptorAtIndex:i]));
        for (NSInteger j = 1; j <= tabs.numberOfItems; j++) {
            Descriptor *tab = [tabs descriptorAtIndex:j];
            if (![getData(target, property('ttty', tab)).stringValue isEqualToString:device]) continue;
            if (matched) return @{@"status": @"ambiguous"};
            matched = tab;
        }
    }
    if (!matched) return @{@"status": @"unmatched"};
    NSArray *tab = rgb(getData(target, property('pbcl', matched)));
    NSArray *settings = rgb(getData(target, property('pbcl', property('tcst', matched))));
    if (![getData(target, property('ttty', matched)).stringValue isEqualToString:device])
        return @{@"status": @"tab-changed"};
    return @{@"status": @"matched", @"tab": tab ?: NSNull.null, @"settings": settings ?: NSNull.null};
}

int main(void) {
    @autoreleasepool {
        NSData *result = [NSJSONSerialization dataWithJSONObject:readTab() options:0 error:NULL];
        fwrite(result.bytes, 1, result.length, stdout);
        putchar('\n');
    }
}
