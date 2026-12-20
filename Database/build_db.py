import argparse
import os
import sqlite3

base_dir = os.path.dirname(os.path.abspath(__file__))
db_path = os.path.join(base_dir, "epack.db")
parser = argparse.ArgumentParser(description="Build the E-PACK SQLite database from schema and seed SQL.")
parser.add_argument(
  "--recreate",
  action="store_true",
  help="Delete and rebuild the existing epack.db. Use only when intentionally resetting the database.",
)
args = parser.parse_args()

# Danh sách file chạy theo đúng thứ tự yêu cầu
sql_files = ["schema.sql", "seed_data.sql", "test_queries.sql"]

if os.path.exists(db_path) and not args.recreate:
  raise SystemExit(f"Database đã tồn tại: {db_path}. Dùng --recreate nếu muốn xóa và tạo lại.")

if os.path.exists(db_path):
  os.remove(db_path)
  print(f"Đã xóa database cũ theo yêu cầu: {db_path}")

# Kết nối và tạo file database mới
conn = sqlite3.connect(db_path)
cursor = conn.cursor()

# Bật kiểm tra khóa ngoại (Foreign Keys) trong SQLite
cursor.execute("PRAGMA foreign_keys = ON;")

try:
  for file_name in sql_files:
    file_path = os.path.join(base_dir, file_name)

    if not os.path.exists(file_path):
      print(f"❌ Không tìm thấy file: {file_path}")
      break

    print(f"⏳ Đang thực thi: {file_name}...")
    with open(file_path, "r", encoding="utf-8") as f:
      sql_script = f.read()

    # Nếu là file test_queries.sql, tách từng lệnh để in kết quả SELECT ra màn hình
    if file_name == "test_queries.sql":
      statements = sql_script.split(";")
      for stmt in statements:
        stmt = stmt.strip()
        if stmt:
          cursor.execute(stmt)
          if stmt.upper().startswith("SELECT"):
            rows = cursor.fetchall()
            print(f"   👉 Kết quả truy vấn ({len(rows)} dòng):")
            for row in rows[:5]:  # In tối đa 5 dòng đầu để xem thử
              print(f"      {row}")
    else:
      cursor.executescript(sql_script)

    print(f"✅ Hoàn thành: {file_name}\n")

  conn.commit()
  print(f"🎉 THÀNH CÔNG! File database đã được tạo tại:\n{db_path}")

except sqlite3.Error as e:
  print(f"⚠️ LỖI SQL khi đang chạy file '{file_name}':\n{e}")
  conn.rollback()

finally:
  conn.close()
