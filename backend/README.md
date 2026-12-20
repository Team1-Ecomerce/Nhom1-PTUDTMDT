# E-PACK ASP.NET Core Mock API

This folder now contains a runnable ASP.NET Core mock API. It uses an in-memory static RFQ list; it does not use SQL Server, EF Core, authentication, or persistent storage.

## Layout

```text
backend/
  Contracts/
    ChatDto.cs
    RfqDto.cs
  Controllers/
    ChatController.example.cs
    RfqController.cs
  Properties/
    launchSettings.json
  Services/
    MockChatResponder.cs
  EPack.Api.csproj
  Program.cs
```

The API exposes:

- `POST /api/chat` using `ChatRequest` and `ChatResponse`.
- `GET /api/rfqs` returning the in-memory RFQ list.
- `POST /api/rfqs` adding a validated RFQ to that list.

`ChatController.example.cs` retains the example filename, but is compiled by `EPack.Api.csproj`; `MockChatResponder` is registered by `Program.cs` and returns a fixed demo response. The RFQ seed and new RFQs disappear when the process restarts.

## Run locally

Install the .NET 9 SDK, trust the local HTTPS development certificate if prompted, then run:

```powershell
dotnet dev-certs https --trust
dotnet run --project backend/EPack.Api.csproj
```

The launch profile listens on `https://localhost:7001` and `http://localhost:5000`. The frontend example config uses `https://localhost:7001/api`.

## CORS and frontend config

`Program.cs` allows the local Live Server origins `http://localhost:5500` and `http://127.0.0.1:5500`, plus the GitHub Pages origin `https://lvtnz98.github.io`. Change the allow-list to the exact origin(s) where the frontend is hosted.

Copy `frontend/js/config.example.js` to `frontend/js/config.js`. Set `BACKEND_TYPE` to `aspnet` and enable `FEATURE_FLAGS.USE_REAL_RFQ_API` or `FEATURE_FLAGS.USE_REAL_CHAT_API` to use those endpoints. Each switch is independent. If the RFQ service cannot reach the API, it reports the fallback and uses its browser `localStorage` mock.

`PaymentController.example.cs` exposes `/api/payments/create` and `/api/payments/verify` as scaffolding only; both return HTTP 501 until gateway signing, persistence, and callback verification are implemented. Keep `FEATURE_FLAGS.USE_REAL_PAYMENT_API` false until then. Configure MoMo (`MoMo:PartnerCode`, `MoMo:AccessKey`, `MoMo:SecretKey`) and VNPay (`VNPay:TmnCode`, `VNPay:HashSecret`) through the ignored local `backend/appsettings.Development.json` or environment variables, and use a managed secret store in deployment. Never commit these keys or put production credentials in browser code. A personal Gemini demo key may be used only in the ignored local `frontend/js/config.js`; it is visible to the browser and must not be a production key. `.gitignore` excludes that file, `.env`, `appsettings.Development.json`, and .NET build directories.
