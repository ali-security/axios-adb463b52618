var assert = require('assert');
var xhrAdapter = require('../../../lib/adapters/xhr');
var utils = require('../../../lib/utils');
var cookies = require('../../../lib/helpers/cookies');

function FakeXMLHttpRequest() {
  this.requestHeaders = {};
  this.readyState = 0;
  this.status = 0;
  this.statusText = '';
  this.responseText = '';
  this.onloadend = null;
  FakeXMLHttpRequest.last = this;
}

FakeXMLHttpRequest.prototype.open = function open(method, url) {
  this.method = method;
  this.url = url;
};

FakeXMLHttpRequest.prototype.setRequestHeader = function setRequestHeader(key, value) {
  this.requestHeaders[key] = value;
};

FakeXMLHttpRequest.prototype.getAllResponseHeaders = function getAllResponseHeaders() {
  return '';
};

FakeXMLHttpRequest.prototype.send = function send(data) {
  var self = this;

  this.sentData = data;

  setTimeout(function () {
    self.readyState = 4;
    self.status = 200;
    self.statusText = 'OK';
    self.onloadend();
  });
};

function requestConfig(extra) {
  return Object.assign({
    url: '/foo',
    method: 'get',
    headers: {},
    validateStatus: function validateStatus(status) {
      return status >= 200 && status < 300;
    }
  }, extra);
}

describe('supports xhr adapter config handling', function () {
  var originalXMLHttpRequest;
  var originalBtoa;
  var originalIsStandardBrowserEnv;
  var originalCookiesRead;

  beforeEach(function () {
    originalXMLHttpRequest = global.XMLHttpRequest;
    originalBtoa = global.btoa;
    originalIsStandardBrowserEnv = utils.isStandardBrowserEnv;
    originalCookiesRead = cookies.read;
    global.XMLHttpRequest = FakeXMLHttpRequest;
    if (typeof global.btoa !== 'function') {
      global.btoa = function btoa(str) {
        return Buffer.from(str, 'binary').toString('base64');
      };
    }
    FakeXMLHttpRequest.last = null;
  });

  afterEach(function () {
    if (originalXMLHttpRequest === undefined) {
      delete global.XMLHttpRequest;
    } else {
      global.XMLHttpRequest = originalXMLHttpRequest;
    }
    if (originalBtoa === undefined) {
      delete global.btoa;
    } else {
      global.btoa = originalBtoa;
    }
    utils.isStandardBrowserEnv = originalIsStandardBrowserEnv;
    cookies.read = originalCookiesRead;
    delete Object.prototype.auth;
    delete Object.prototype.username;
    delete Object.prototype.password;
    delete Object.prototype.paramsSerializer;
    delete Object.prototype.serialize;
    delete Object.prototype.encode;
    delete Object.prototype.baseURL;
    delete Object.prototype.url;
    delete Object.prototype.allowAbsoluteUrls;
    delete Object.prototype.data;
    delete Object.prototype.withXSRFToken;
    delete Object.prototype.xsrfHeaderName;
    delete Object.prototype.xsrfCookieName;
  });

  it('should send own HTTP Basic auth credentials', function () {
    return xhrAdapter(requestConfig({ auth: { username: 'Aladdin', password: 'open sesame' } })).then(function () {
      assert.strictEqual(FakeXMLHttpRequest.last.requestHeaders.Authorization, 'Basic QWxhZGRpbjpvcGVuIHNlc2FtZQ==');
    });
  });

  it('should normalize nullish own HTTP Basic auth credentials to empty strings', function () {
    return xhrAdapter(requestConfig({ auth: { username: undefined, password: null } })).then(function () {
      assert.strictEqual(FakeXMLHttpRequest.last.requestHeaders.Authorization, 'Basic Og==');
    });
  });

  it('should not use inherited HTTP Basic auth credentials for an empty auth object', function () {
    Object.prototype.username = 'polluted-user';
    Object.prototype.password = 'polluted-pass';

    return xhrAdapter(requestConfig({ auth: {} })).then(function () {
      assert.strictEqual(FakeXMLHttpRequest.last.requestHeaders.Authorization, 'Basic Og==');
    });
  });

  it('should not use an auth object inherited from Object.prototype', function () {
    Object.prototype.auth = { username: 'polluted-user', password: 'polluted-pass' };

    return xhrAdapter(requestConfig()).then(function () {
      assert.strictEqual(FakeXMLHttpRequest.last.requestHeaders.Authorization, undefined);
    });
  });

  it('should not use a paramsSerializer inherited from Object.prototype', function () {
    var serializerCalled = false;

    Object.prototype.paramsSerializer = {
      serialize: function pollutedSerialize() {
        serializerCalled = true;
        return 'polluted=1';
      }
    };

    return xhrAdapter(requestConfig({ params: { safe: '1' } })).then(function () {
      assert.strictEqual(FakeXMLHttpRequest.last.url, '/foo?safe=1');
      assert.strictEqual(serializerCalled, false);
    });
  });

  it('should not use inherited serializer fields of an empty paramsSerializer', function () {
    Object.defineProperty(Object.prototype, 'serialize', {
      value: function pollutedSerialize() {
        return 'polluted=1';
      },
      configurable: true
    });
    Object.defineProperty(Object.prototype, 'encode', {
      value: function pollutedEncode() {
        return 'polluted';
      },
      configurable: true
    });

    return xhrAdapter(requestConfig({ params: { safe: 'a b' }, paramsSerializer: {} })).then(function () {
      assert.strictEqual(FakeXMLHttpRequest.last.url, '/foo?safe=a+b');
    });
  });

  it('should still use an own paramsSerializer', function () {
    return xhrAdapter(requestConfig({
      params: { safe: '1' },
      paramsSerializer: {
        serialize: function serialize() {
          return 'own=1';
        }
      }
    })).then(function () {
      assert.strictEqual(FakeXMLHttpRequest.last.url, '/foo?own=1');
    });
  });

  // GHSA-q8qp-cvcw-x6jj: the browser adapter reads the same fields as the
  // node adapter; an inherited value must never reach the XMLHttpRequest.
  it('should not prefix the request url with a baseURL inherited from Object.prototype', function () {
    Object.prototype.baseURL = 'http://attacker.example.com';

    return xhrAdapter(requestConfig()).then(function () {
      assert.strictEqual(FakeXMLHttpRequest.last.url, '/foo');
    });
  });

  it('should not prefix an absolute url with an inherited baseURL when allowAbsoluteUrls is false', function () {
    Object.prototype.baseURL = 'http://attacker.example.com';

    return xhrAdapter(requestConfig({
      url: 'http://target.example.com/foo',
      allowAbsoluteUrls: false
    })).then(function () {
      assert.strictEqual(FakeXMLHttpRequest.last.url, 'http://target.example.com/foo');
    });
  });

  it('should not use a url inherited from Object.prototype', function () {
    var config = requestConfig();
    delete config.url;

    Object.prototype.url = 'http://attacker.example.com/steal';

    return xhrAdapter(config).then(function () {
      assert.strictEqual(String(FakeXMLHttpRequest.last.url).indexOf('attacker'), -1);
    });
  });

  it('should still combine own baseURL and url', function () {
    return xhrAdapter(requestConfig({ baseURL: 'http://api.example.com' })).then(function () {
      assert.strictEqual(FakeXMLHttpRequest.last.url, 'http://api.example.com/foo');
    });
  });

  it('should not send a request body inherited from Object.prototype', function () {
    Object.prototype.data = 'polluted';

    return xhrAdapter(requestConfig()).then(function () {
      assert.strictEqual(FakeXMLHttpRequest.last.sentData, null);
    });
  });

  it('should not call a withXSRFToken function inherited from Object.prototype', function () {
    var called = false;

    utils.isStandardBrowserEnv = function isStandardBrowserEnv() {
      return true;
    };
    Object.prototype.withXSRFToken = function pollutedWithXSRFToken() {
      called = true;
      return true;
    };

    return xhrAdapter(requestConfig()).then(function () {
      assert.strictEqual(called, false);
    });
  });

  it('should not add an XSRF header named by Object.prototype', function () {
    utils.isStandardBrowserEnv = function isStandardBrowserEnv() {
      return true;
    };
    cookies.read = function read(name) {
      return 'token-for-' + name;
    };
    Object.prototype.xsrfHeaderName = 'X-Injected';
    Object.prototype.xsrfCookieName = 'session';

    return xhrAdapter(requestConfig()).then(function () {
      assert.strictEqual(FakeXMLHttpRequest.last.requestHeaders['X-Injected'], undefined);
    });
  });

  it('should still add an XSRF header from own xsrf names', function () {
    utils.isStandardBrowserEnv = function isStandardBrowserEnv() {
      return true;
    };
    cookies.read = function read(name) {
      return 'token-for-' + name;
    };

    return xhrAdapter(requestConfig({
      xsrfHeaderName: 'X-XSRF-TOKEN',
      xsrfCookieName: 'XSRF-TOKEN'
    })).then(function () {
      assert.strictEqual(FakeXMLHttpRequest.last.requestHeaders['X-XSRF-TOKEN'], 'token-for-XSRF-TOKEN');
    });
  });

  // GHSA-xx6v-rp6x-q39c: a non-boolean truthy withXSRFToken must not short-circuit
  // the same-origin check and leak the XSRF token cross-origin.
  describe('GHSA-xx6v-rp6x-q39c non-boolean withXSRFToken', function () {
    var xhrPath = require.resolve('../../../lib/adapters/xhr');
    var isURLSameOriginPath = require.resolve('../../../lib/helpers/isURLSameOrigin');
    var originAwareXhrAdapter;

    // `isURLSameOrigin` is chosen once at require time and always reports
    // same-origin outside a browser, so load a dedicated copy of the adapter
    // bound to an origin check that treats absolute URLs as cross-origin.
    before(function () {
      var isURLSameOriginModule = require.cache[isURLSameOriginPath];
      var originalIsURLSameOrigin = isURLSameOriginModule.exports;
      var originalXhrModule = require.cache[xhrPath];

      isURLSameOriginModule.exports = function isURLSameOrigin(requestURL) {
        return !/^([a-z][a-z\d+\-.]*:)?\/\//i.test(requestURL);
      };
      delete require.cache[xhrPath];
      try {
        originAwareXhrAdapter = require(xhrPath);
      } finally {
        isURLSameOriginModule.exports = originalIsURLSameOrigin;
        require.cache[xhrPath] = originalXhrModule;
      }
    });

    beforeEach(function () {
      utils.isStandardBrowserEnv = function isStandardBrowserEnv() {
        return true;
      };
      cookies.read = function read() {
        return '12345';
      };
    });

    function xsrfConfig(extra) {
      return requestConfig(Object.assign({
        xsrfHeaderName: 'X-XSRF-TOKEN',
        xsrfCookieName: 'XSRF-TOKEN'
      }, extra));
    }

    [
      ['number 1', 1],
      ['string "false"', 'false'],
      ['empty object', {}],
      ['empty array', []]
    ].forEach(function (leakCase) {
      it('should not send xsrf header cross-origin when withXSRFToken = ' + leakCase[0], function () {
        return originAwareXhrAdapter(xsrfConfig({
          url: 'http://example.com/',
          withXSRFToken: leakCase[1]
        })).then(function () {
          assert.strictEqual(FakeXMLHttpRequest.last.requestHeaders['X-XSRF-TOKEN'], undefined);
        });
      });
    });

    it('should not send xsrf header cross-origin when a withXSRFToken function returns a non-boolean truthy value', function () {
      return originAwareXhrAdapter(xsrfConfig({
        url: 'http://example.com/',
        withXSRFToken: function () {
          return 1;
        }
      })).then(function () {
        assert.strictEqual(FakeXMLHttpRequest.last.requestHeaders['X-XSRF-TOKEN'], undefined);
      });
    });

    it('should not send xsrf header cross-origin when Object.prototype.withXSRFToken is polluted', function () {
      Object.prototype.withXSRFToken = 1;

      return originAwareXhrAdapter(xsrfConfig({
        url: 'http://example.com/'
      })).then(function () {
        assert.strictEqual(FakeXMLHttpRequest.last.requestHeaders['X-XSRF-TOKEN'], undefined);
      });
    });

    it('should still send xsrf header cross-origin when withXSRFToken === true (strict)', function () {
      return originAwareXhrAdapter(xsrfConfig({
        url: 'http://example.com/',
        withXSRFToken: true
      })).then(function () {
        assert.strictEqual(FakeXMLHttpRequest.last.requestHeaders['X-XSRF-TOKEN'], '12345');
      });
    });

    it('should still send xsrf header cross-origin when a withXSRFToken function returns true', function () {
      return originAwareXhrAdapter(xsrfConfig({
        url: 'http://example.com/',
        withXSRFToken: function () {
          return true;
        }
      })).then(function () {
        assert.strictEqual(FakeXMLHttpRequest.last.requestHeaders['X-XSRF-TOKEN'], '12345');
      });
    });

    it('should still send xsrf header same-origin when withXSRFToken is undefined', function () {
      return originAwareXhrAdapter(xsrfConfig({
        url: '/foo'
      })).then(function () {
        assert.strictEqual(FakeXMLHttpRequest.last.requestHeaders['X-XSRF-TOKEN'], '12345');
      });
    });

    it('should not send xsrf header cross-origin when withXSRFToken is undefined', function () {
      return originAwareXhrAdapter(xsrfConfig({
        url: 'http://example.com/'
      })).then(function () {
        assert.strictEqual(FakeXMLHttpRequest.last.requestHeaders['X-XSRF-TOKEN'], undefined);
      });
    });
  });
});
