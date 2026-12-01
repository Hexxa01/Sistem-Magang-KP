import 'dart:convert';

import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:rancak_trip/api.dart';
import 'package:rancak_trip/main.dart';

void main() {
  testWidgets(
    'public catalog, search, unauthenticated profile and map fallback',
    (tester) async {
      FlutterSecureStorage.setMockInitialValues({});
      final requests = <Uri>[];
      final client = MockClient((request) async {
        requests.add(request.url);
        if (request.url.path.endsWith('/auth/me')) {
          return http.Response('{"message":"Silakan masuk."}', 401);
        }
        if ((request.url.path.endsWith('/destinations') ||
            request.url.path.endsWith('/recommendations'))) {
          return http.Response(
            jsonEncode({
              'items': [
                {
                  'id': 'demo-fixture',
                  'name': 'Lembah Contoh',
                  'category': 'Alam',
                  'region': 'Sumatera Barat',
                  'demo': true,
                },
              ],
              'page': 1,
              'hasNext': false,
            }),
            200,
          );
        }
        return http.Response('[]', 200);
      });
      await tester.pumpWidget(RancakApp(api: Api(client: client)));
      await tester.pumpAndSettle();
      expect(find.text('Jelajahi Rancaknyo Sumatera Barat.'), findsOneWidget);
      await tester.tap(find.text('Eksplorasi'));
      await tester.pumpAndSettle();
      expect(find.text('Lembah Contoh'), findsOneWidget);
      await tester.tap(find.text('Tampilkan peta'));
      await tester.pumpAndSettle();
      expect(find.text('Belum ada destinasi dengan koordinat'), findsOneWidget);
      await tester.tap(find.text('Profil'));
      await tester.pumpAndSettle();
      expect(find.text('Masuk'), findsOneWidget);
      expect(
        requests.any((uri) => uri.path.endsWith('/public/destinations')),
        true,
      );
    },
  );
}
