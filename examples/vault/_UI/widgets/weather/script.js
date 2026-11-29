(() => {
  const $ = id => root.querySelector("#" + id);
  const config = ui.context.config || {};
  const metric = config.units !== "imperial";
  const refreshMinutes = Math.max(5, Math.min(120, Number(config.refreshMinutes) || 15));
  const cacheTtl = refreshMinutes * 60 * 1000;
  const configLatitude = toNumber(config.latitude, 51.05);
  const configLongitude = toNumber(config.longitude, 3.72);
  const configCity = String(config.city || "Gent");
  const LOCATION_KEY = "janus:weather:location";
  const hasConfigLocation =
    Number.isFinite(Number(config.latitude)) && Number.isFinite(Number(config.longitude));

  const legacyLocation = hasConfigLocation ? null : readSavedLocation();
  let latitude = hasConfigLocation ? configLatitude : legacyLocation ? legacyLocation.latitude : 51.05;
  let longitude = hasConfigLocation ? configLongitude : legacyLocation ? legacyLocation.longitude : 3.72;
  let place = hasConfigLocation ? configCity : legacyLocation ? legacyLocation.city : configCity;
  let controller = null;
  let placeController = null;
  let timer = null;
  let loading = false;

  function toNumber(value, fallback) {
    const number = Number(value);
    return Number.isFinite(number) ? number : fallback;
  }

  function readSavedLocation() {
    try {
      const value = JSON.parse(localStorage.getItem(LOCATION_KEY) || "null");
      if (!value || !Number.isFinite(value.latitude) || !Number.isFinite(value.longitude) || typeof value.city !== "string") {
        return null;
      }
      return {
        latitude: value.latitude,
        longitude: value.longitude,
        city: value.city,
        queryName: typeof value.queryName === "string" ? value.queryName : ""
      };
    } catch {
      return null;
    }
  }

  function saveLocation() {
    setMessage("Saving location…");
    void ui.block
      .setConfig({
        city: place,
        latitude,
        longitude
      })
      .then(() => {
        try {
          localStorage.removeItem(LOCATION_KEY);
        } catch {}
      })
      .catch(error => {
        setMessage(`Could not save location: ${error.message}`);
      });
  }

  function migrateLocation() {
    if (!legacyLocation) return;
    void ui.block
      .setConfig({
        city: legacyLocation.city,
        latitude: legacyLocation.latitude,
        longitude: legacyLocation.longitude
      })
      .then(() => {
        try {
          localStorage.removeItem(LOCATION_KEY);
        } catch {}
      })
      .catch(error => {
        console.warn("Janus weather: could not migrate the saved location to block config.", error);
      });
  }

  function applyLocation(nextLatitude, nextLongitude, nextPlace, queryName) {
    latitude = nextLatitude;
    longitude = nextLongitude;
    place = nextPlace;
    $("city").textContent = place;
    $("placeQuery").value = queryName || "";
    saveLocation();
  }

  function setMessage(text) {
    $("message").textContent = text || "";
  }

  function cacheKey() {
    return `janus:weather:${latitude.toFixed(3)}:${longitude.toFixed(3)}:${metric ? "c" : "f"}`;
  }

  function readCache() {
    try {
      const value = JSON.parse(localStorage.getItem(cacheKey()) || "null");
      return value && value.data ? value : null;
    } catch {
      return null;
    }
  }

  function writeCache(data) {
    try {
      localStorage.setItem(cacheKey(), JSON.stringify({ at: Date.now(), data }));
    } catch {}
  }

  function weatherUrl() {
    const params = new URLSearchParams({
      latitude: String(latitude),
      longitude: String(longitude),
      current: "temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m",
      daily: "weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max",
      timezone: "auto",
      forecast_days: "5"
    });
    if (!metric) {
      params.set("temperature_unit", "fahrenheit");
      params.set("wind_speed_unit", "mph");
    }
    return `https://api.open-meteo.com/v1/forecast?${params.toString()}`;
  }

  function describe(code) {
    if (code === 0) return { icon: "☀️", label: "Clear" };
    if (code === 1) return { icon: "🌤️", label: "Mostly clear" };
    if (code === 2) return { icon: "⛅", label: "Partly cloudy" };
    if (code === 3) return { icon: "☁️", label: "Cloudy" };
    if (code === 45 || code === 48) return { icon: "🌫️", label: "Fog" };
    if (code >= 51 && code <= 57) return { icon: "🌦️", label: "Drizzle" };
    if (code >= 61 && code <= 67) return { icon: "🌧️", label: "Rain" };
    if (code >= 71 && code <= 77) return { icon: "🌨️", label: "Snow" };
    if (code >= 80 && code <= 82) return { icon: "🌦️", label: "Showers" };
    if (code >= 85 && code <= 86) return { icon: "🌨️", label: "Snow showers" };
    if (code >= 95) return { icon: "⛈️", label: "Thunderstorm" };
    return { icon: "🌡️", label: "Unknown" };
  }

  function formatTime(timestamp) {
    return new Date(timestamp).toLocaleTimeString("en-GB", {
      hour: "2-digit",
      minute: "2-digit"
    });
  }

  function render(data, at, fromCache) {
    const current = data && data.current;
    if (!current) throw new Error("Incomplete weather data.");

    const currentUnits = data.current_units || {};
    const tempUnit = currentUnits.temperature_2m || (metric ? "°C" : "°F");
    const windUnit = currentUnits.wind_speed_10m || (metric ? "km/h" : "mph");
    const now = describe(current.weather_code);

    $("city").textContent = place;
    $("nowIcon").textContent = now.icon;
    $("nowTemp").textContent = `${Math.round(current.temperature_2m)}${tempUnit}`;
    $("nowDesc").textContent = now.label;
    $("feels").textContent = `${Math.round(current.apparent_temperature)}${tempUnit}`;
    $("wind").textContent = `${Math.round(current.wind_speed_10m)} ${windUnit}`;
    $("humidity").textContent = `${Math.round(current.relative_humidity_2m)}%`;
    $("updated").textContent = `${fromCache ? "Last updated" : "Updated"} ${formatTime(at)}`;

    const daily = data.daily;
    const todayMax = daily?.temperature_2m_max?.[0];
    const todayMin = daily?.temperature_2m_min?.[0];
    const todayRain = daily?.precipitation_probability_max?.[0];
    const range = [];
    if (Number.isFinite(todayMax)) range.push(`↑${Math.round(todayMax)}°`);
    if (Number.isFinite(todayMin)) range.push(`↓${Math.round(todayMin)}°`);
    if (Number.isFinite(todayRain) && todayRain > 0) range.push(`☔ ${todayRain}%`);
    $("nowRange").textContent = range.join(" · ");

    const container = $("days");
    container.replaceChildren();
    if (!daily || !Array.isArray(daily.time)) return;

    const count = Math.min(5, daily.time.length);
    for (let index = 0; index < count; index++) {
      const day = daily.time[index];
      const dayDate = new Date(`${day}T12:00:00`);
      const dayWeather = describe(daily.weather_code[index]);
      const max = Math.round(daily.temperature_2m_max[index]);
      const min = Math.round(daily.temperature_2m_min[index]);
      const rain = daily.precipitation_probability_max[index];
      const isToday = index === 0;

      const card = document.createElement("div");
      card.className = `wx-day${isToday ? " today" : ""}`;

      const name = document.createElement("span");
      name.className = "wx-day-name";
      name.textContent = isToday ? "today" : dayDate.toLocaleDateString("en-GB", { weekday: "short" });

      const date = document.createElement("span");
      date.className = "wx-day-date";
      date.textContent = dayDate.toLocaleDateString("en-GB", { day: "2-digit", month: "2-digit" });

      const icon = document.createElement("span");
      icon.className = "wx-day-icon";
      icon.textContent = dayWeather.icon;
      icon.title = dayWeather.label;

      const temperature = document.createElement("span");
      temperature.className = "wx-day-temp";
      const maxEl = document.createElement("span");
      maxEl.textContent = `${max}°`;
      const minEl = document.createElement("span");
      minEl.className = "min";
      minEl.textContent = ` / ${min}°`;
      temperature.append(maxEl, minEl);

      const rainEl = document.createElement("span");
      rainEl.className = "wx-day-rain";
      rainEl.textContent = Number.isFinite(rain) && rain > 0 ? `☔ ${rain}%` : "";
      rainEl.classList.toggle("high", Number.isFinite(rain) && rain >= 50);

      card.append(name, date, icon, temperature, rainEl);
      container.append(card);
    }
  }

  async function load(force) {
    const cached = readCache();
    if (cached) render(cached.data, cached.at, true);
    if (cached && !force && Date.now() - cached.at < cacheTtl) {
      setMessage("");
      return;
    }
    if (loading) return;

    loading = true;
    $("refresh").disabled = true;
    if (!cached) {
      $("nowDesc").textContent = "Loading…";
      $("nowRange").textContent = "";
      setMessage("Loading weather…");
    }

    controller?.abort();
    controller = new AbortController();
    const timeout = setTimeout(() => controller?.abort(), 12000);

    try {
      const response = await fetch(weatherUrl(), { signal: controller.signal });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const data = await response.json();
      writeCache(data);
      render(data, Date.now(), false);
      setMessage("");
    } catch (error) {
      if (error.name === "AbortError") {
        setMessage("Weather request timed out.");
      } else {
        setMessage(`Weather unavailable: ${error.message}`);
      }
      if (!cached) {
        $("nowTemp").textContent = "–°";
        $("nowDesc").textContent = "No data";
        $("nowRange").textContent = "";
        $("feels").textContent = "–";
        $("wind").textContent = "–";
        $("humidity").textContent = "–";
        $("updated").textContent = "Offline";
      }
    } finally {
      clearTimeout(timeout);
      loading = false;
      $("refresh").disabled = false;
    }
  }

  function browserPosition() {
    return new Promise((resolve, reject) => {
      if (!navigator.geolocation) {
        reject(new Error("Geolocation is not available."));
        return;
      }
      navigator.geolocation.getCurrentPosition(resolve, reject, {
        enableHighAccuracy: false,
        timeout: 8000,
        maximumAge: 600000
      });
    });
  }

  async function searchPlace(query) {
    const value = String(query || "").split(",")[0].trim();
    if (!value) {
      setMessage("Type a city.");
      return;
    }

    placeController?.abort();
    placeController = new AbortController();
    const timeout = setTimeout(() => placeController?.abort(), 10000);
    const button = $("placeSearch");
    if (button) button.disabled = true;
    setMessage("Searching place…");

    try {
      const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(value)}&count=1&language=en&format=json`;
      const response = await fetch(url, { signal: placeController.signal });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const data = await response.json();
      const result = data && Array.isArray(data.results) ? data.results[0] : null;
      if (!result) throw new Error("No place found.");
      const label = [result.name, result.admin1, result.country].filter(Boolean).join(", ");
      applyLocation(result.latitude, result.longitude, label, result.name);
      $("placeDetails")?.removeAttribute("open");
      setMessage("");
      await load(true);
    } catch (error) {
      if (error.name === "AbortError") setMessage("Place search timed out.");
      else setMessage(`Place search failed: ${error.message}`);
    } finally {
      clearTimeout(timeout);
      if (button) button.disabled = false;
    }
  }

  function clearSavedLocation() {
    placeController?.abort();
    setMessage("Resetting location…");
    void ui.block
      .setConfig({
        city: null,
        latitude: null,
        longitude: null
      })
      .then(() => {
        try {
          localStorage.removeItem(LOCATION_KEY);
        } catch {}
      })
      .catch(error => {
        setMessage(`Could not reset location: ${error.message}`);
      });
  }

  async function locate() {
    setMessage("Getting location…");

    try {
      const position = await browserPosition();
      applyLocation(position.coords.latitude, position.coords.longitude, "My location", "");
      setMessage("");
      void load(true);
      return;
    } catch (error) {
      console.warn("Janus weather: browser geolocation failed, falling back to IP location.", error);
    }

    const ipController = new AbortController();
    const timeout = setTimeout(() => ipController.abort(), 8000);
    try {
      const response = await fetch("https://ipwho.is/", { signal: ipController.signal });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const data = await response.json();
      if (!data || data.success === false || !Number.isFinite(data.latitude) || !Number.isFinite(data.longitude)) {
        throw new Error(data?.message || "No location found");
      }
      const label = [data.city, data.region, data.country].filter(Boolean).join(", ") || "My location";
      applyLocation(data.latitude, data.longitude, label, "");
      setMessage(`Location via IP: ${label} (approximate)`);
      void load(true);
    } catch (error) {
      setMessage(`Location failed. Set latitude/longitude in the code block. (${error.message})`);
    } finally {
      clearTimeout(timeout);
    }
  }

  $("refresh").addEventListener("click", () => void load(true));
  $("locate").addEventListener("click", locate);
  $("placeForm").addEventListener("submit", event => {
    event.preventDefault();
    void searchPlace($("placeQuery").value);
  });
  $("clearPlace").addEventListener("click", clearSavedLocation);

  window.addEventListener("online", () => void load(true));
  timer = setInterval(() => void load(true), refreshMinutes * 60 * 1000);
  ui.onUnload(() => {
    clearInterval(timer);
    controller?.abort();
    placeController?.abort();
  });

  if (legacyLocation && legacyLocation.queryName) $("placeQuery").value = legacyLocation.queryName;
  $("city").textContent = place;
  migrateLocation();
  void load(false);
})();
