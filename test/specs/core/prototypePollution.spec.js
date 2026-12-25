describe('Prototype Pollution Protection', function() {
  beforeEach(function() {
    jasmine.Ajax.install();
  });

  afterEach(function() {
    jasmine.Ajax.uninstall();
    delete Object.prototype.paramsSerializer;
  });

  it('should not use a paramsSerializer inherited from Object.prototype after config cloning', function(done) {
    var serializerCalled = false;

    Object.prototype.paramsSerializer = function pollutedSerializer() {
      serializerCalled = true;
      return 'polluted=1';
    };

    var instance = axios.create();

    instance.interceptors.request.use(function(config) {
      var clone = {};

      for (var key in config) {
        if (Object.prototype.hasOwnProperty.call(config, key)) {
          clone[key] = config[key];
        }
      }

      return clone;
    });

    instance.get('/foo', {params: {safe: '1'}});

    setTimeout(function() {
      var request = jasmine.Ajax.requests.mostRecent();

      expect(serializerCalled).toBe(false);
      expect(request.url).toEqual('/foo?safe=1');
      done();
    }, 100);
  });
});
