import { ConfigService } from '@nestjs/config';
import { ServiceUnavailableException } from '@nestjs/common';
import { AssistantModelService } from './assistant-model.service';

describe('AssistantModelService provider boundary', () => {
  const originalFetch = global.fetch;
  let fetchMock: jest.Mock;
  let model: AssistantModelService;
  beforeEach(() => {
    fetchMock = jest.fn(); global.fetch = fetchMock;
    model = new AssistantModelService(new ConfigService({ AI_PROVIDER: 'ollama', OLLAMA_MODEL: 'qwen3:4b-instruct', AI_TIMEOUT_MS: 1000 }));
  });
  afterEach(() => { global.fetch = originalFetch; });
  it('uses local structured non-streaming JSON, preserving history roles', async () => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ message: { content: JSON.stringify({action:'ADD_WATER',reply:'',amount:250}) } })));
    expect(await model.plan('250 ml', [{message:'Ghi nước',response:'Bao nhiêu ml?'}])).toMatchObject({action:'ADD_WATER',amount:250});
    const [url, options] = fetchMock.mock.calls[0]; const body = JSON.parse(options.body);
    expect(url).toBe('http://127.0.0.1:11434/api/chat'); expect(body.stream).toBe(false);
    expect(body.format.properties.action.enum).toContain('ADD_MEAL');
    expect(body.messages.map(m=>m.role)).toEqual(['system','user','assistant','user']);
  });
  it('marks backend-supplied diary data as incomplete context for the model', async () => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ message: { content: JSON.stringify({ action: 'CHAT', reply: 'Đây là ước tính.' }) } })));
    await model.plan('Nhận xét giúp tôi', [], false, { journal: { source: 'day', date: '2026-09-10', coverage: 'Nhật ký có thể chưa đầy đủ.' } });
    const body = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(body.messages[0].content).toContain('NHẬT KÝ THAM CHIẾU');
    expect(body.messages[0].content).toContain('Nhật ký có thể chưa đầy đủ.');
  });
  it('rejects malformed or unsupported output without a success fallback', async () => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify({message:{content:'{"action":"DELETE_USER","reply":"done"}'}})));
    await expect(model.plan('hello',[])).rejects.toBeInstanceOf(ServiceUnavailableException);
  });
  it('fails closed on network timeout without claiming readiness', async () => {
    fetchMock.mockRejectedValue(new Error('timeout'));
    await expect(model.plan('hello',[])).rejects.toBeInstanceOf(ServiceUnavailableException);
    expect(await model.status()).toMatchObject({isAvailable:false,lastFailureAt:expect.any(String)});
  });
  it('retries transient failures at most once', async () => {
    fetchMock.mockImplementation(async()=>new Response('{}',{status:503}));
    await expect(model.plan('hello',[])).rejects.toBeInstanceOf(ServiceUnavailableException);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
  it('read-only questions reject model write actions', async () => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify({message:{content:'{"action":"ADD_WATER","reply":"","amount":250}'}})));
    await expect(model.plan('hello',[],true)).rejects.toBeInstanceOf(ServiceUnavailableException);
  });
});
