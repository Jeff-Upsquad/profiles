import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:talent_app/models/auth_response.dart';
import 'package:talent_app/models/talent_profile.dart';
import 'package:talent_app/providers/providers.dart';
import 'package:talent_app/providers/talent_providers.dart';
import 'package:talent_app/widgets/paused_profile_banner.dart';

/// Authenticated talent without running the real session restore.
class _AuthedTalent extends AuthNotifier {
  @override
  AuthState build() => AuthState(
        status: AuthStatus.authenticated,
        user: AuthUser(id: 'talent-1', email: 't@example.com', role: 'talent'),
      );
}

class _AuthedAgency extends AuthNotifier {
  @override
  AuthState build() => AuthState(
        status: AuthStatus.authenticated,
        user: AuthUser(id: 'agency-1', email: 'a@example.com', role: 'agency'),
      );
}

const _pausedDesigner = TalentProfile(
  id: 'p-1',
  category: ProfileCategory(id: 'design', name: 'Designer'),
  status: 'approved',
  // Admin pause: status stays approved, is_active flips false.
  isActive: false,
);

const _liveDesigner = TalentProfile(
  id: 'p-2',
  category: ProfileCategory(id: 'design', name: 'Designer'),
  status: 'approved',
  isActive: true,
);

Widget _app(AuthNotifier Function() auth, List<TalentProfile> profiles) {
  return ProviderScope(
    overrides: [
      authProvider.overrideWith(auth),
      myProfilesProvider.overrideWith((ref) async => profiles),
    ],
    child: MaterialApp(
      home: const Scaffold(body: Text('PAGE')),
      builder: (context, child) => PausedProfileBanner(
        child: child ?? const SizedBox.shrink(),
      ),
    ),
  );
}

void main() {
  testWidgets('shows the paused banner above the current screen', (tester) async {
    await tester.pumpWidget(_app(_AuthedTalent.new, const [_pausedDesigner]));
    await tester.pump();

    expect(find.textContaining('profile has been paused'), findsOneWidget);
    expect(find.text('Contact Support'), findsOneWidget);
    expect(find.text('PAGE'), findsOneWidget);
  });

  testWidgets('stays hidden while every profile is live', (tester) async {
    await tester.pumpWidget(_app(_AuthedTalent.new, const [_liveDesigner]));
    await tester.pump();

    expect(find.textContaining('paused'), findsNothing);
    expect(find.text('Contact Support'), findsNothing);
    expect(find.text('PAGE'), findsOneWidget);
  });

  testWidgets('stays hidden for non-talent accounts', (tester) async {
    await tester.pumpWidget(_app(_AuthedAgency.new, const [_pausedDesigner]));
    await tester.pump();

    expect(find.textContaining('paused'), findsNothing);
    expect(find.text('PAGE'), findsOneWidget);
  });
}
