const request = require('supertest');
const { expect } = require('chai');
const { _reset } = require('../src/store');

require('dotenv').config();
const app = require('../src/index');

beforeEach(() => {
  _reset();
});

describe('POST /request', () => {
  it('returns 200 for a valid request', async () => {
    const res = await request(app)
      .post('/request')
      .send({ user_id: 'alice', payload: 'hello' });

    expect(res.status).to.equal(200);
    expect(res.body.success).to.be.true;
    expect(res.body.userId).to.equal('alice');
    expect(res.body.remainingRequests).to.equal(4);
  });

  it('returns 400 if user_id is missing', async () => {
    const res = await request(app)
      .post('/request')
      .send({ payload: 'hello' });

    expect(res.status).to.equal(400);
    expect(res.body.error).to.include('user_id');
  });

  it('returns 400 if user_id is empty string', async () => {
    const res = await request(app)
      .post('/request')
      .send({ user_id: '   ', payload: 'hello' });

    expect(res.status).to.equal(400);
  });

  it('returns 400 if payload is missing', async () => {
    const res = await request(app)
      .post('/request')
      .send({ user_id: 'alice' });

    expect(res.status).to.equal(400);
    expect(res.body.error).to.include('payload');
  });

  it('returns 429 on the 6th request', async () => {
    for (let i = 0; i < 5; i++) {
      await request(app).post('/request').send({ user_id: 'alice', payload: 'x' });
    }

    const res = await request(app)
      .post('/request')
      .send({ user_id: 'alice', payload: 'x' });

    expect(res.status).to.equal(429);
    expect(res.body.retryAfterSeconds).to.be.greaterThan(0);
    expect(res.headers['retry-after']).to.exist;
  });

  it('does not affect other users when one is rate limited', async () => {
    for (let i = 0; i < 5; i++) {
      await request(app).post('/request').send({ user_id: 'alice', payload: 'x' });
    }

    const res = await request(app)
      .post('/request')
      .send({ user_id: 'bob', payload: 'x' });

    expect(res.status).to.equal(200);
  });

  it('trims whitespace from user_id', async () => {
    const res = await request(app)
      .post('/request')
      .send({ user_id: '  alice  ', payload: 'x' });

    expect(res.status).to.equal(200);
    expect(res.body.userId).to.equal('alice');
  });

  it('handles concurrent requests without exceeding the limit', async () => {
    // Fire 10 parallel requests for the same user
    const results = await Promise.all(
      Array.from({ length: 10 }, () =>
        request(app).post('/request').send({ user_id: 'alice', payload: 'x' })
      )
    );

    const allowed = results.filter((r) => r.status === 200);
    const blocked = results.filter((r) => r.status === 429);

    expect(allowed.length).to.equal(5);
    expect(blocked.length).to.equal(5);
  });
});

describe('GET /stats', () => {
  it('returns empty object when no requests made', async () => {
    const res = await request(app).get('/stats');
    expect(res.status).to.equal(200);
    expect(res.body).to.deep.equal({});
  });

  it('returns correct stats after requests', async () => {
    await request(app).post('/request').send({ user_id: 'alice', payload: 'x' });
    await request(app).post('/request').send({ user_id: 'alice', payload: 'x' });

    const res = await request(app).get('/stats');
    expect(res.status).to.equal(200);
    expect(res.body.alice.totalRequests).to.equal(2);
    expect(res.body.alice.currentWindowCount).to.equal(2);
    expect(res.body.alice.remainingInWindow).to.equal(3);
  });

  it('tracks blocked requests in stats', async () => {
    for (let i = 0; i < 6; i++) {
      await request(app).post('/request').send({ user_id: 'alice', payload: 'x' });
    }

    const res = await request(app).get('/stats');
    expect(res.body.alice.totalRequests).to.equal(5);
    expect(res.body.alice.blockedRequests).to.equal(1);
  });

  it('tracks multiple users independently', async () => {
    await request(app).post('/request').send({ user_id: 'alice', payload: 'x' });
    await request(app).post('/request').send({ user_id: 'bob', payload: 'x' });
    await request(app).post('/request').send({ user_id: 'bob', payload: 'x' });

    const res = await request(app).get('/stats');
    expect(res.body.alice.totalRequests).to.equal(1);
    expect(res.body.bob.totalRequests).to.equal(2);
  });
});

describe('404 handler', () => {
  it('returns 404 for unknown routes', async () => {
    const res = await request(app).get('/unknown');
    expect(res.status).to.equal(404);
  });
});
