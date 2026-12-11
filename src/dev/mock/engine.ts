import type { Auth, Connection, HassEntity } from 'home-assistant-js-websocket';

import {
  type EntityDomain,
  entityRefs,
  firstTile,
  getConfig,
  heatingEntities,
  type RuntimeConfig,
  type TileConfig,
  type TileType,
} from '@/config/config.ts';
import { MOCK_MARKER } from '@/dev/mock/marker.ts';
import {
  AC_DEFAULT_MODE,
  acAttributes,
  acOddAttributes,
  applyClimateService,
  MOCK_AC_ROOMS,
} from '@/dev/mock/scenarios/ac.ts';
import { calendarScenarios } from '@/dev/mock/scenarios/calendar.ts';
import { acHistory, climateHistory } from '@/dev/mock/scenarios/climate.ts';
import {
  cameraAttributes,
  DOUBLE_FIRE_MS,
  packageCameraAttributes,
  ringAttributes,
} from '@/dev/mock/scenarios/door.ts';
import {
  applyHeatingService,
  BOOST_TARGET,
  DEMAND_BOUNDARIES,
  demandHistory,
  heatingAttributes,
  heatingFixture,
  heatingStateOf,
  MOCK_ROOMS,
  type MockHeatingState,
  NEXT_TARGET,
  nextChangeAt,
  powerHistory,
  SCHEDULED_TARGET,
} from '@/dev/mock/scenarios/heating.ts';
import {
  dailyFor,
  forecastFor,
  sunAttributes,
  warningAttributes,
  warningScenarios,
  weatherScenarios,
} from '@/dev/mock/scenarios/weather.ts';
import {
  MOCK_WEBRTC,
  mockGo2rtc,
  type MockPeer,
  type MockWebRtc,
  OFFER_FAILED,
} from '@/dev/mock/webrtc.ts';
import type { HaDeps } from '@/services/ha/store.ts';

/** An entity that is not in the config, to prove the store filters. */
export const UNRELATED_ID = 'switch.mock_unrelated';

/**
 * What a test or the dev panel can do to the fake HA. Milestone 1 needs only
 * the light's on, off and unavailable states; later milestones add controls
 * here (failing calls, dropped connections, a doorbell ring) as they need them.
 */
export type MockControls = {
  getState: (id: string) => HassEntity | undefined;
  /** Changes an entity as if HA or a physical switch had. */
  setState: (
    id: string,
    state: string,
    attributes?: Record<string, unknown>,
  ) => void;
  setUnavailable: (id: string) => void;
  /** Drops an entity from HA entirely, as a wrong or deleted ID would. */
  removeEntity: (id: string) => void;
  /** Fires the connection's `disconnected` / `ready` events. */
  setConnected: (connected: boolean) => void;
  /** Whether the mock connection is currently up, as last set by `setConnected`. */
  isConnected: () => boolean;
  /** Makes `weather.get_forecasts` fail, to test the tile keeping its last forecast. */
  failForecast: (failing: boolean) => void;
  /** Whether forecast fetches are currently set to fail. */
  isForecastFailing: () => boolean;
  /** Makes switch and climate service calls (the light, the AC) fail, to test rollback. */
  failServices: (failing: boolean) => void;
  /** Whether switch and climate service calls are currently set to fail. */
  isServicesFailing: () => boolean;
  /** Switches the weather entity (state, attributes and forecast) to a scenario. */
  setWeather: (scenarioId: string) => void;
  /** The id of the current weather scenario. */
  getWeatherScenario: () => string;
  /** Ids and labels only: the data stays in mock code, out of the production bundle. */
  weatherScenarios: { id: string; label: string }[];
  /** Switches the weather warnings sensor to a scenario. */
  setWarnings: (scenarioId: string) => void;
  /** The id of the current warnings scenario. */
  getWarningsScenario: () => string;
  /** Ids and labels only, as for weather. */
  warningScenarios: { id: string; label: string }[];
  /** Switches every calendar's events to a scenario. */
  setCalendar: (scenarioId: string) => void;
  /** The id of the current calendar scenario. */
  getCalendarScenario: () => string;
  /** Makes calendar event fetches fail, to test the tile keeping its events. */
  failCalendar: (failing: boolean) => void;
  /** Whether calendar fetches are currently set to fail. */
  isCalendarFailing: () => boolean;
  /** Ids and labels only, as for weather. */
  calendarScenarios: { id: string; label: string }[];
  /** Gives an AC room's unit (the first by default) holes in its data and an option with no label (or restores it). */
  setAcOdd: (odd: boolean, room?: number) => void;
  /** Whether an AC room's unit (the first by default) is showing odd data. */
  isAcOdd: (room?: number) => boolean;
  /** Puts a heating room (by index, the first by default) in one of its four display states (power × control). */
  setHeating: (state: MockHeatingState, room?: number) => void;
  /** A heating room's current display state. */
  getHeating: (room?: number) => MockHeatingState;
  /** Takes a heating room's target away, as a thermostat that reports none. */
  clearHeatingTarget: (room?: number) => void;
  /** Whether the boiler is called for heat (home-wide). */
  setHeatingDemand: (demand: boolean) => void;
  /** Sets a heating room's power in percent; demand is on above 0. */
  setHeatingPower: (percent: number, room?: number) => void;
  /** Makes the demand history fetch fail. */
  failHistory: (failing: boolean) => void;
  /** Whether the demand history fetch is set to fail. */
  isHistoryFailing: () => boolean;
  /**
   * Rings the doorbell: its state becomes the time of the ring. With `double`
   * it fires twice, 160 ms apart, as one press of the real doorbell does.
   */
  ring: (double?: boolean) => void;
  /** How the camera answers WebRTC (see `MockWebRtc`). */
  setWebRtc: (mode: MockWebRtc) => void;
  getWebRtc: () => MockWebRtc;
  /** Ids and labels only, as for weather. */
  webRtcModes: { id: MockWebRtc; label: string }[];
  /** Calls `listener` after every change the mock makes; returns the unsubscribe. */
  subscribe: (listener: () => void) => () => void;
};

const SWITCH_SERVICES = new Set(['turn_on', 'turn_off', 'toggle']);

/** The state of an entity the mock has no scenario for, by domain. */
const DEFAULT_STATE: Partial<Record<EntityDomain, string>> = {
  binary_sensor: 'on',
  button: 'unknown',
  sensor: '0',
  sun: 'above_horizon',
};

const plainEntity = (
  domain: EntityDomain,
  scenario: { state: string; attributes: Record<string, unknown> },
) => {
  if (domain === 'weather') return scenario;
  if (domain === 'climate') return { state: 'off', attributes: acAttributes() };
  return { state: DEFAULT_STATE[domain] ?? 'off', attributes: {} };
};

export const createMockHa = (cfg: RuntimeConfig = getConfig()) => {
  const entities = new Map<string, HassEntity>();
  const subscribers = new Set<(all: Record<string, HassEntity>) => void>();
  let connected = true;
  const watchers = new Set<() => void>();
  const publish = () => {
    // While disconnected HA's updates don't arrive; they are replayed on reconnect.
    if (connected) {
      const all = Object.fromEntries(entities);
      subscribers.forEach((subscriber) => subscriber(all));
    }
    watchers.forEach((watcher) => watcher());
  };

  const make = (
    id: string,
    state: string,
    attributes: Record<string, unknown> = {},
  ): HassEntity => {
    const now = new Date().toISOString();
    return {
      entity_id: id,
      state,
      attributes,
      last_changed: now,
      last_updated: now,
      context: { id: MOCK_MARKER, parent_id: null, user_id: null },
    };
  };

  /**
   * The mock's controls act on the first tile of each type; any further tiles
   * get a plain default state (below) and no scenarios.
   */
  const mockTile = <T extends TileType>(type: T): TileConfig<T> => {
    const tile = firstTile(type, cfg);
    if (!tile) throw new Error(`The mock needs a ${type} tile in its config`);
    return tile;
  };

  const light = mockTile('toggle').entities.entity;
  entities.set(light, make(light, 'off'));
  const weather = mockTile('weather').entities.entity;
  const scenarios = weatherScenarios();
  let scenario = scenarios[0]!;
  entities.set(weather, make(weather, scenario.state, scenario.attributes));
  const sun = mockTile('weather').entities.sun;
  if (sun)
    entities.set(sun, make(sun, 'above_horizon', sunAttributes(Date.now())));
  const alerts = mockTile('weather').entities.alerts;
  let warningScenario = warningScenarios[0]!;
  const warningsState = () =>
    warningAttributes(warningScenario.id, Date.now()).warnings.length;
  if (alerts)
    entities.set(
      alerts,
      make(
        alerts,
        String(warningsState()),
        warningAttributes(warningScenario.id, Date.now()),
      ),
    );
  let calendarScenario = calendarScenarios[0]!;
  let calendarFails = false;
  // The scenarios name their calendars: any other is the family's.
  const calendarIds = new Set<string>();
  for (const tile of cfg.tiles) {
    if (tile.type !== 'calendar') continue;
    for (const { entity } of tile.calendars) calendarIds.add(entity);
  }
  const SCENARIO_KEY: Record<string, string> = {
    'calendar.birthdays': 'calendarBirthdays',
    'calendar.f1': 'calendarF1',
  };
  for (const id of calendarIds) entities.set(id, make(id, 'off'));
  /** Each AC room's unit, in the config's order. */
  const acUnits = mockTile('ac').rooms.map((r) => r.entities.climate);
  const ac = acUnits[0]!;
  entities.set(ac, make(ac, 'off', acAttributes()));
  acUnits.slice(1).forEach((id, i) => {
    const seed = MOCK_AC_ROOMS[i + 1] ?? MOCK_AC_ROOMS[0]!;
    entities.set(
      id,
      make(id, seed.state, {
        ...acAttributes(),
        temperature: seed.target,
        current_temperature: seed.current,
      }),
    );
  });
  const room = mockTile('temperature').entities;
  const roomTemp = room.temperature;
  entities.set(roomTemp, make(roomTemp, '22.2', { unit_of_measurement: '°C' }));
  entities.set(
    room.humidity,
    make(room.humidity, '50.9', { unit_of_measurement: '%' }),
  );
  if (room.battery) {
    entities.set(
      room.battery,
      make(room.battery, '100', { unit_of_measurement: '%' }),
    );
  }
  const heatingTile = mockTile('heating');
  /** Each room's entities with the house's, in the config's order. */
  const heatingRooms = heatingTile.rooms.map((r) =>
    heatingEntities(heatingTile, r),
  );
  const heatingIds = heatingRooms[0]!;
  const heatingDemand = heatingIds.demand;
  heatingRooms.forEach((ids, i) => {
    const seed = MOCK_ROOMS[i] ?? MOCK_ROOMS[0]!;
    const fixture = heatingFixture(seed.state);
    entities.set(
      ids.climate,
      make(
        ids.climate,
        fixture.power,
        heatingAttributes(seed.target, seed.current),
      ),
    );
    entities.set(ids.schedule, make(ids.schedule, fixture.schedule));
    const sensors: [string | undefined, string, string?][] = [
      [ids.power, String(seed.power), '%'],
      [ids.humidity, String(seed.humidity), '%'],
      [ids.nextChange, nextChangeAt(Date.now())],
      [ids.nextTarget, String(NEXT_TARGET), '°C'],
    ];
    for (const [id, state, unit] of sensors) {
      if (id)
        entities.set(
          id,
          make(id, state, unit ? { unit_of_measurement: unit } : {}),
        );
    }
    // Presses never change a button's state, as in HA.
    entities.set(ids.resume, make(ids.resume, 'unknown'));
  });
  entities.set(heatingDemand, make(heatingDemand, 'on'));
  entities.set(heatingIds.cloud, make(heatingIds.cloud, 'on'));
  entities.set(heatingIds.boost, make(heatingIds.boost, 'unknown'));
  /** The room whose climate, or resume button, is `id`. */
  const roomOf = (id: string) =>
    heatingRooms.findIndex((ids) => ids.climate === id || ids.resume === id);
  const door = mockTile('door').entities;
  // `unknown` is how HA shows a doorbell that hasn't rung since it restarted.
  entities.set(door.ring, make(door.ring, 'unknown', ringAttributes()));
  entities.set(door.camera, make(door.camera, 'idle', cameraAttributes()));
  if (door.packageCamera)
    entities.set(
      door.packageCamera,
      make(door.packageCamera, 'idle', packageCameraAttributes()),
    );
  // Every other entity (the first tile's switches, further tiles) starts plain.
  for (const { id, domain } of entityRefs(cfg)) {
    if (entities.has(id)) continue;
    const { state, attributes } = plainEntity(domain, scenario);
    entities.set(id, make(id, state, attributes));
  }
  let historyFails = false;
  // What `climate.turn_on` restores, as the real unit does.
  const acLastMode = new Map<string, string>();
  /** The AC rooms (by index) showing odd data. */
  const acOdd = new Set<number>();
  let forecastFails = false;
  let servicesFail = false;
  entities.set(UNRELATED_ID, make(UNRELATED_ID, 'off'));

  const setState: MockControls['setState'] = (id, state, attributes) => {
    // A new object per change, as the real library gives, so the store's
    // reference comparison sees it.
    entities.set(
      id,
      make(id, state, attributes ?? entities.get(id)?.attributes),
    );
    publish();
  };

  /**
   * Sets a room's heating power (percent) and, with it, the boiler's demand
   * flag: on while any room asks for heat, as Tado does.
   */
  const setDemand = (percent: number, room = 0) => {
    const power = heatingRooms[room]?.power;
    if (power) {
      entities.set(
        power,
        make(power, String(percent), { unit_of_measurement: '%' }),
      );
    }
    const any = heatingRooms.some(
      (ids) => Number(entities.get(ids.power ?? '')?.state) > 0,
    );
    entities.set(
      heatingDemand,
      make(heatingDemand, percent > 0 || any ? 'on' : 'off'),
    );
  };

  /** Changes a room's power, control and target together, with one update. */
  const setHeatingParts = (
    power: string,
    scheduleOn: boolean,
    target: unknown,
    demand?: boolean,
    room = 0,
  ) => {
    const ids = heatingRooms[room]!;
    const climate = entities.get(ids.climate);
    // Setting `undefined` drops the target, as a thermostat that doesn't report one.
    entities.set(
      ids.climate,
      make(ids.climate, power, { ...climate?.attributes, temperature: target }),
    );
    entities.set(ids.schedule, make(ids.schedule, scheduleOn ? 'on' : 'off'));
    if (demand !== undefined) setDemand(demand ? 100 : 0, room);
    publish();
  };

  const fail = (message: string) =>
    Promise.reject(new Error(`Mock HA: ${message}`));

  // The camera's WebRTC signalling, as HA brokers it for go2rtc (docs/doorbell.md#webrtc).
  let webrtcMode: MockWebRtc = 'ok';
  const peers = new Map<string, MockPeer>();
  const cameraMessage = (msg: Record<string, unknown>) => {
    if (msg.type === 'camera/capabilities')
      return Promise.resolve({
        frontend_stream_types:
          webrtcMode === 'unsupported' ? ['hls'] : ['hls', 'web_rtc'],
        two_way_audio: false,
      });
    if (msg.type === 'camera/webrtc/get_client_config')
      return Promise.resolve({ configuration: { iceServers: [] } });
    if (msg.type === 'camera/webrtc/candidate') {
      peers
        .get(String(msg.session_id))
        ?.addCandidate(msg.candidate as RTCIceCandidateInit);
      return Promise.resolve(null);
    }
    return fail(`unknown command ${String(msg.type)}`);
  };
  const offer = (
    send: (msg: unknown) => void,
    msg: { entity_id: string; offer: string },
  ) => {
    const session = crypto.randomUUID();
    // Asynchronous, as HA's replies are.
    void Promise.resolve().then(() => {
      send({ type: 'session', session_id: session });
      if (webrtcMode === 'silent') return;
      if (webrtcMode !== 'ok' || typeof RTCPeerConnection === 'undefined') {
        send(OFFER_FAILED);
        return;
      }
      const snapshot = `/api/camera_proxy/${msg.entity_id}?token=${String(cameraAttributes().access_token)}`;
      peers.set(session, mockGo2rtc(msg.offer, snapshot, send));
    });
    return () => {
      peers.get(session)?.close();
      peers.delete(session);
      return Promise.resolve();
    };
  };

  const listeners = new Map<string, Set<() => void>>();
  const connection = {
    sendMessagePromise: (msg: Record<string, unknown>) =>
      connected ? cameraMessage(msg) : fail('connection lost'),
    subscribeMessage: (
      send: (msg: unknown) => void,
      msg: { type: string; entity_id: string; offer: string },
    ) =>
      connected && msg.type === 'camera/webrtc/offer'
        ? Promise.resolve(offer(send, msg))
        : fail(`cannot subscribe to ${msg.type}`),
    addEventListener: (event: string, listener: () => void) => {
      listeners.set(event, (listeners.get(event) ?? new Set()).add(listener));
    },
    removeEventListener: (event: string, listener: () => void) => {
      listeners.get(event)?.delete(listener);
    },
    close: () => {},
  } as unknown as Connection;

  const getForecasts = (id: string, type: unknown) => {
    if (!entities.has(id)) return fail(`unknown entity ${id}`);
    if (forecastFails) return fail('forecast failed');
    const forecast =
      type === 'daily'
        ? dailyFor(scenario, Date.now())
        : forecastFor(scenario, Date.now());
    return Promise.resolve({ response: { [id]: { forecast } } });
  };

  const pressButton = (id: string) => {
    if (servicesFail) return fail('service call failed');
    const room = roomOf(id);
    if (room >= 0) {
      setHeatingParts('heat', true, SCHEDULED_TARGET, undefined, room);
    } else if (id === heatingIds.boost) {
      // Tado boosts every room.
      heatingRooms.forEach((_, i) =>
        setHeatingParts('heat', false, BOOST_TARGET, true, i),
      );
    }
    return Promise.resolve();
  };

  const callHeating = (
    entity: HassEntity,
    service: string,
    data: Record<string, unknown> | undefined,
  ) => {
    if (servicesFail) return fail('service call failed');
    if (entity.state === 'unavailable') return fail('heating unavailable');
    const room = roomOf(entity.entity_id);
    try {
      const next = applyHeatingService(
        entity.state,
        entity.attributes,
        entities.get(heatingRooms[room]!.schedule)?.state === 'on',
        service,
        data,
      );
      // With no heating, the room isn't calling for heat.
      setHeatingParts(
        next.power,
        next.scheduleOn,
        next.target,
        next.power === 'off' ? false : undefined,
        room,
      );
      return Promise.resolve();
    } catch (err) {
      return Promise.reject(err as Error);
    }
  };

  const callClimate = (
    id: string,
    entity: HassEntity,
    service: string,
    data: Record<string, unknown> | undefined,
  ) => {
    if (servicesFail) return fail('service call failed');
    try {
      const next = applyClimateService(
        entity.state,
        entity.attributes,
        service,
        acLastMode.get(id) ?? AC_DEFAULT_MODE,
        data,
      );
      if (next.state !== 'off') acLastMode.set(id, next.state);
      setState(id, next.state, next.attributes);
      return Promise.resolve();
    } catch (err) {
      return Promise.reject(err as Error);
    }
  };

  const deps = {
    createConnection: () => Promise.resolve(connection),
    subscribeEntities: (_conn, onChange) => {
      subscribers.add(onChange);
      onChange(Object.fromEntries(entities));
      return () => {
        subscribers.delete(onChange);
      };
    },
    fetchCalendarEvents: (_auth, entityId) => {
      if (!connected) {
        return Promise.reject(new Error('Mock HA: connection lost'));
      }
      if (calendarFails) {
        return Promise.reject(new Error('Mock HA: calendar failed'));
      }
      if (!calendarIds.has(entityId) || !entities.has(entityId)) {
        return Promise.reject(new Error(`Mock HA: unknown entity ${entityId}`));
      }
      const key = SCENARIO_KEY[entityId] ?? 'calendarFamily';
      return Promise.resolve(calendarScenario.events(new Date())[key] ?? []);
    },
    fetchHistory: (_auth, entityId) => {
      if (!connected) {
        return Promise.reject(new Error('Mock HA: connection lost'));
      }
      if (historyFails) {
        return Promise.reject(new Error('Mock HA: history failed'));
      }
      const now = Date.now();
      if (entityId === heatingDemand)
        return Promise.resolve(demandHistory(now));
      if (heatingRooms.some((ids) => ids.power === entityId))
        return Promise.resolve(powerHistory(now));
      if (entityId === ac) return Promise.resolve(acHistory(now));
      if (entityId === roomTemp || entityId === room.humidity) {
        const reading = (id: string, fallback: number) =>
          Number(entities.get(id)?.state) || fallback;
        const history = climateHistory(now, DEMAND_BOUNDARIES, {
          temperature: reading(roomTemp, 22),
          humidity: reading(room.humidity, 50),
        });
        return Promise.resolve(
          entityId === roomTemp ? history.temperature : history.humidity,
        );
      }
      return Promise.resolve([]);
    },
    callService: (_conn, domain, service, data, target) => {
      if (!connected) return fail('connection lost');
      if (domain === 'weather' && service === 'get_forecasts') {
        return getForecasts(
          (target as { entity_id: string }).entity_id,
          (data as { type?: unknown } | undefined)?.type,
        );
      }
      const id = (target as { entity_id?: string } | undefined)?.entity_id;
      const entity = id ? entities.get(id) : undefined;
      if (!id || !entity) return fail(`unknown entity ${id}`);
      const input = data as Record<string, unknown> | undefined;
      if (domain === 'button' && service === 'press') return pressButton(id);
      if (domain === 'climate' && roomOf(id) >= 0) {
        return callHeating(entity, service, input);
      }
      if (domain === 'climate') return callClimate(id, entity, service, input);
      if (domain !== 'switch' || !SWITCH_SERVICES.has(service)) {
        return fail(`no service ${domain}.${service}`);
      }
      if (servicesFail) return fail('service call failed');
      const on =
        service === 'toggle' ? entity.state !== 'on' : service === 'turn_on';
      setState(id, on ? 'on' : 'off');
      return Promise.resolve();
    },
  } as HaDeps;

  const controls: MockControls = {
    getState: (id) => entities.get(id),
    setState,
    setUnavailable: (id) => setState(id, 'unavailable'),
    removeEntity: (id) => {
      entities.delete(id);
      publish();
    },
    setConnected: (value) => {
      connected = value;
      listeners.get(value ? 'ready' : 'disconnected')?.forEach((l) => l());
      // Like the library's resubscribe, bring subscribers up to date.
      publish();
    },
    isConnected: () => connected,
    failForecast: (failing) => {
      forecastFails = failing;
      watchers.forEach((watcher) => watcher());
    },
    isForecastFailing: () => forecastFails,
    failServices: (failing) => {
      servicesFail = failing;
      watchers.forEach((watcher) => watcher());
    },
    isServicesFailing: () => servicesFail,
    setAcOdd: (odd, room = 0) => {
      const id = acUnits[room];
      if (id === undefined) return;
      if (odd) acOdd.add(room);
      else acOdd.delete(room);
      const unit = entities.get(id);
      setState(
        id,
        unit?.state ?? 'off',
        odd
          ? acOddAttributes()
          : {
              ...acAttributes(),
              temperature: unit?.attributes.temperature,
              current_temperature:
                MOCK_AC_ROOMS[room]?.current ??
                acAttributes().current_temperature,
            },
      );
    },
    isAcOdd: (room = 0) => acOdd.has(room),
    setHeating: (state, room = 0) => {
      const { power, schedule, target } = heatingFixture(state);
      setHeatingParts(
        power,
        schedule === 'on',
        target,
        power === 'off' ? false : undefined,
        room,
      );
    },
    getHeating: (room = 0) =>
      heatingStateOf(
        entities.get(heatingRooms[room]!.climate)?.state,
        entities.get(heatingRooms[room]!.schedule)?.state,
      ),
    clearHeatingTarget: (room = 0) => {
      const { climate } = heatingRooms[room]!;
      const { temperature: _gone, ...attributes } =
        entities.get(climate)?.attributes ?? {};
      setState(climate, entities.get(climate)?.state ?? 'heat', attributes);
    },
    setHeatingDemand: (demand) => {
      // No demand means no room is asking for heat.
      if (demand) setDemand(100);
      else heatingRooms.forEach((_, i) => setDemand(0, i));
      publish();
    },
    setHeatingPower: (percent, room = 0) => {
      setDemand(percent, room);
      publish();
    },
    failHistory: (failing) => {
      historyFails = failing;
      watchers.forEach((watcher) => watcher());
    },
    isHistoryFailing: () => historyFails,
    getWeatherScenario: () => scenario.id,
    setWeather: (id) => {
      scenario = scenarios.find((s) => s.id === id) ?? scenario;
      setState(weather, scenario.state, scenario.attributes);
    },
    getWarningsScenario: () => warningScenario.id,
    setWarnings: (id) => {
      warningScenario =
        warningScenarios.find((s) => s.id === id) ?? warningScenario;
      if (alerts)
        setState(
          alerts,
          String(warningsState()),
          warningAttributes(warningScenario.id, Date.now()),
        );
    },
    warningScenarios: warningScenarios.map(({ id, label }) => ({ id, label })),
    getCalendarScenario: () => calendarScenario.id,
    setCalendar: (id) => {
      calendarScenario =
        calendarScenarios.find((s) => s.id === id) ?? calendarScenario;
      // As HA does when events change, touch the entities so the store refetches.
      for (const id of calendarIds) entities.set(id, make(id, 'off'));
      publish();
    },
    failCalendar: (failing) => {
      calendarFails = failing;
      watchers.forEach((watcher) => watcher());
    },
    isCalendarFailing: () => calendarFails,
    calendarScenarios: calendarScenarios.map(({ id, label }) => ({
      id,
      label,
    })),
    weatherScenarios: scenarios.map(({ id, label }) => ({ id, label })),
    ring: (double = false) => {
      const fire = () =>
        setState(door.ring, new Date().toISOString(), ringAttributes('ring'));
      fire();
      if (double) setTimeout(fire, DOUBLE_FIRE_MS);
    },
    setWebRtc: (mode) => {
      webrtcMode = mode;
      watchers.forEach((watcher) => watcher());
    },
    getWebRtc: () => webrtcMode,
    webRtcModes: MOCK_WEBRTC,
    subscribe: (listener) => {
      watchers.add(listener);
      return () => {
        watchers.delete(listener);
      };
    },
  };

  return {
    deps,
    controls,
    /** The mock needs no credentials. */
    getAuth: () => Promise.resolve({} as Auth),
  };
};
