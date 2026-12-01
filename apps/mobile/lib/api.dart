import 'dart:convert';

import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:http/http.dart' as http;

const apiBase = String.fromEnvironment(
  'API_URL',
  defaultValue: 'http://10.0.2.2:4000/v3',
);
const webBase = String.fromEnvironment(
  'WEB_URL',
  defaultValue: 'http://10.0.2.2:3000',
);
const nativeHeaders = {'X-Rancak-Client': 'native'};
typedef Json = Map<String, dynamic>;

class ApiException implements Exception {
  final int status;
  final String message;
  const ApiException(this.status, this.message);
  @override
  String toString() => message;
}

class Api {
  Api({http.Client? client, FlutterSecureStorage? storage})
    : _client = client ?? http.Client(),
      _storage = storage ?? const FlutterSecureStorage();
  final http.Client _client;
  final FlutterSecureStorage _storage;
  String? _access;
  String? _refresh;
  Future<void>? _renewal;

  Future<void> init() async {
    _refresh = await _storage.read(key: 'rancak_refresh');
  }

  Future<void> clear() async {
    _access = null;
    _refresh = null;
    await _storage.delete(key: 'rancak_refresh');
  }

  Uri uri(String path, [Map<String, String>? query]) =>
      Uri.parse(apiBase + path).replace(queryParameters: query);

  Future<void> _save(Json data) async {
    _access = data['accessToken'] as String;
    _refresh = data['refreshToken'] as String;
    await _storage.write(key: 'rancak_refresh', value: _refresh);
  }

  Future<dynamic> _request(
    String path,
    String method,
    Json? body,
    Map<String, String>? query,
  ) async {
    final request = http.Request(method, uri(path, query));
    request.headers.addAll(nativeHeaders);
    if (_access != null) request.headers['Authorization'] = 'Bearer $_access';
    if (body != null) {
      request.headers['Content-Type'] = 'application/json';
      request.body = jsonEncode(body);
    }
    final response = await _client
        .send(request)
        .then(http.Response.fromStream)
        .timeout(const Duration(seconds: 20));
    final dynamic data;
    try {
      data = jsonDecode(utf8.decode(response.bodyBytes));
    } on FormatException {
      throw ApiException(response.statusCode, 'Layanan belum dapat diakses.');
    }
    if (response.statusCode >= 400) {
      throw ApiException(
        response.statusCode,
        data['message'] as String? ?? 'Permintaan gagal.',
      );
    }
    return data;
  }

  Future<void> _refreshSession() async {
    try {
      await _save(
        await _request('/auth/refresh', 'POST', {
              'refreshToken': _refresh,
            }, null)
            as Json,
      );
    } on ApiException catch (e) {
      if (e.status == 401) await clear();
      rethrow;
    }
  }

  Future<dynamic> call(
    String path, {
    String method = 'GET',
    Json? body,
    Map<String, String>? query,
    bool renew = true,
  }) async {
    try {
      return await _request(path, method, body, query);
    } on ApiException catch (e) {
      if (e.status != 401 || !renew || _refresh == null) rethrow;
      _renewal ??= _refreshSession().whenComplete(() => _renewal = null);
      await _renewal;
      return _request(path, method, body, query);
    }
  }

  Future<void> login(Json value) async => _save(
    await call('/auth/login', method: 'POST', body: value, renew: false)
        as Json,
  );

  Future<void> switchRole(Json value) async =>
      _save(await call('/auth/role', method: 'POST', body: value) as Json);

  Future<void> logout() async {
    await call(
      '/auth/logout',
      method: 'POST',
      body: {if (_refresh != null) 'refreshToken': _refresh},
      renew: false,
    );
    await clear();
  }
}

List<Json> objects(dynamic value) => (value as List).cast<Json>();
