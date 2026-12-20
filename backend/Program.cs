using EPack.Api.Controllers;
using EPack.Api.Services;

var builder = WebApplication.CreateBuilder(args);

builder.Services.AddControllers();
builder.Services.AddSingleton<IChatResponder, MockChatResponder>();
builder.Services.AddCors(options =>
{
    options.AddPolicy("EpackFrontend", policy =>
        policy.WithOrigins(
                "http://localhost:5500",
                "http://127.0.0.1:5500",
                "https://lvtnz98.github.io")
            .AllowAnyHeader()
            .AllowAnyMethod());
});

var app = builder.Build();

app.UseHttpsRedirection();
app.UseCors("EpackFrontend");
app.MapControllers();

app.Run();
