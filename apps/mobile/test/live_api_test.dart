import 'dart:convert';
import 'dart:math';

import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:http/http.dart' as http;
import 'package:flutter_test/flutter_test.dart';
import 'package:rancak_trip/api.dart';

void main() {
  const live = bool.fromEnvironment('TEST_LIVE');
  test(
    'native client reads published destinations from the live API',
    () async {
      final api = Api();
      final result =
          await api.call('/public/destinations', query: {'q': 'Lembah Harau'})
              as Json;
      final entries = objects(result['items']);
      expect(entries.single['demo'], isTrue);
      final detail =
          await api.call("/public/destinations/${entries.single['id']}")
              as Json;
      expect(detail['name'], 'Lembah Harau');
    },
    skip: !live,
  );

  test('native account survives a restart and is revoked on logout', () async {
    FlutterSecureStorage.setMockInitialValues({});
    final random = Random.secure();
    String secret() =>
        base64Url.encode(List.generate(18, (_) => random.nextInt(256)));
    final email = 'native.${secret().toLowerCase()}@example.test';
    final password = secret();
    final api = Api();
    await api.call(
      '/auth/register',
      method: 'POST',
      body: {
        'email': email,
        'password': password,
        'name': 'Pengguna uji native',
      },
    );
    const mailbox = String.fromEnvironment(
      'TEST_MAIL_URL',
      defaultValue: 'http://127.0.0.1:8025',
    );
    final search = Uri.parse(
      '$mailbox/api/v1/search',
    ).replace(queryParameters: {'query': 'to:$email'});
    final inbox = jsonDecode((await http.get(search)).body) as Json;
    final message = objects(inbox['messages']).single;
    final mail =
        jsonDecode(
              (await http.get(
                Uri.parse("$mailbox/api/v1/message/${message['ID']}"),
              )).body,
            )
            as Json;
    final link = Uri.parse((mail['Text'] as String).trim());
    final token = Uri.splitQueryString(link.fragment)['token'];
    await api.call('/auth/verify', method: 'POST', body: {'token': token});
    await api.login({'email': email, 'password': password});
    final first = await api.call('/auth/me') as Json;
    expect(first['email'], email);
    final restarted = Api();
    await restarted.init();
    final restored = await restarted.call('/auth/me') as Json;
    expect(restored['id'], first['id']);
    expect(restored['role'], 'tourist');
    await restarted.logout();
    await expectLater(
      restarted.call('/auth/me'),
      throwsA(isA<ApiException>().having((e) => e.status, 'status', 401)),
    );
  }, skip: !live);
}
