import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../config/router.dart';
import '../core/theme.dart';
import '../models/talent_profile.dart';
import '../providers/providers.dart';
import '../providers/talent_providers.dart';

/// App-wide strip that tells a talent a job profile is paused and routes them
/// to support.
///
/// Mounted via `MaterialApp.builder` (next to UpdateGate) so it follows the
/// talent across every tab and stacked detail screen. Without it the pause is
/// only visible as a gray pill on the Job Profiles list — meanwhile the offers
/// and jobs tabs just look empty, with no hint why.
///
/// Sits above the Navigator, so it owns the status-bar inset and removes it
/// from the route below to avoid a doubled gap under every AppBar.
class PausedProfileBanner extends ConsumerWidget {
  const PausedProfileBanner({super.key, required this.child});

  final Widget child;

  static const _ink = Color(0xFF9A3412);
  static const _inkSoft = Color(0xFFC2410C);
  static const _edge = Color(0xFFFED7AA);

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final auth = ref.watch(authProvider);
    if (auth.status != AuthStatus.authenticated ||
        auth.user?.isTalent != true) {
      return child;
    }

    final profiles = ref.watch(myProfilesProvider).value;
    final paused = (profiles ?? const <TalentProfile>[])
        .where((p) => !p.isGhost && p.isPaused)
        .toList(growable: false);
    if (paused.isEmpty) return child;

    final title = paused.length == 1
        ? 'Your ${paused.first.displayName} profile has been paused'
        : '${paused.length} of your job profiles have been paused';
    final body = paused.length == 1
        ? "It's hidden from search, so it won't receive new opportunities "
            'until you resume it from Job profiles.'
        : 'Paused profiles are hidden from search and will not receive new '
            'opportunities until you resume them from Job profiles.';

    final topInset = MediaQuery.paddingOf(context).top;

    return Column(
      children: [
        Material(
          color: AppColors.warningBg,
          child: Container(
            width: double.infinity,
            padding: EdgeInsets.fromLTRB(16, topInset + 10, 12, 10),
            decoration: const BoxDecoration(
              border: Border(bottom: BorderSide(color: _edge)),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              mainAxisSize: MainAxisSize.min,
              children: [
                Row(
                  children: [
                    const Icon(Icons.pause_circle_outline,
                        size: 20, color: _inkSoft),
                    const SizedBox(width: 10),
                    Expanded(
                      child: Text(
                        title,
                        style: const TextStyle(
                          color: _ink,
                          fontSize: 13.5,
                          fontWeight: FontWeight.w700,
                          height: 1.25,
                        ),
                      ),
                    ),
                    const SizedBox(width: 8),
                    _SupportButton(
                      onTap: () => ref
                          .read(routerProvider)
                          .push('/more/contact-support'),
                    ),
                  ],
                ),
                const SizedBox(height: 4),
                Padding(
                  padding: const EdgeInsets.only(left: 30, right: 4),
                  child: Text(
                    body,
                    style: const TextStyle(
                      color: _inkSoft,
                      fontSize: 12,
                      height: 1.35,
                    ),
                  ),
                ),
              ],
            ),
          ),
        ),
        Expanded(
          child: MediaQuery.removePadding(
            context: context,
            removeTop: true,
            child: child,
          ),
        ),
      ],
    );
  }
}

class _SupportButton extends StatelessWidget {
  const _SupportButton({required this.onTap});

  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return OutlinedButton(
      onPressed: onTap,
      style: OutlinedButton.styleFrom(
        foregroundColor: PausedProfileBanner._ink,
        backgroundColor: Colors.white.withValues(alpha: 0.7),
        side: const BorderSide(color: Color(0xFFFDBA74)),
        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
        minimumSize: const Size(0, 32),
        tapTargetSize: MaterialTapTargetSize.shrinkWrap,
        visualDensity: VisualDensity.compact,
        textStyle: const TextStyle(fontSize: 12, fontWeight: FontWeight.w600),
      ),
      child: const Text('Contact Support'),
    );
  }
}
