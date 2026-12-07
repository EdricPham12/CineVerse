# CineVerse – Hệ thống đặt vé và quản lý rạp chiếu phim trực tuyến

**Đề tài QIS 403** · HTML, CSS, JavaScript và Node.js · PostgreSQL · CUSTOMER / STAFF / ADMIN

CineVerse hỗ trợ khách hàng chọn phim, suất chiếu, ghế, bắp nước, áp dụng voucher và thanh toán VNPay Sandbox. Nhân viên kiểm vé, tra cứu đơn và giao món; quản trị viên quản lý rạp và theo dõi hoạt động kinh doanh.

Phiên bản hiện tại dùng **barcode Code 128 và mã vé chữ** trên vé điện tử, PDF, bản in và PDF đính kèm Gmail. Không còn mã QR trên vé. Khung CUSTOMER, ADMIN và STAFF được tách riêng, thống nhất dark theme; các màn con có nút quay lại theo lịch sử và trang cha dự phòng.

## 1. Phạm vi 12 Task đã triển khai

| Task | Nội dung trong mã nguồn |
| --- | --- |
| 01 – Nền tảng và bảo mật | Tách module, validation và lỗi API, phân quyền backend, rate limiting, cookie HttpOnly/SameSite, phiên có thể thu hồi, mật khẩu scrypt và APP_SECRET. |
| 02 – Tài khoản | Đăng ký/đăng nhập, Gmail OTP, gửi lại và đếm thời gian, quên/đổi mật khẩu, hồ sơ và ảnh đại diện; giữ tiến trình đặt vé. |
| 03 – Trang chủ | Tìm phim không dấu, lọc/sắp xếp, đang chiếu/sắp chiếu/nổi bật theo vé đã thanh toán, loading/empty state, ảnh dự phòng, responsive. |
| 04 – Chi tiết phim | Thông tin phim, poster/backdrop, trailer khi có nguồn hợp lệ, lịch theo ngày/rạp/phòng, giá và ghế trống, phim liên quan, thông báo mở bán trong tài khoản. |
| 05 – Đặt vé | Sơ đồ ghế động, thường/VIP/đôi/lối đi/bảo trì, giữ ghế có hạn, polling, khôi phục lựa chọn, chống đặt trùng qua transaction và ràng buộc PostgreSQL. |
| 06 – Bắp nước và voucher | Danh mục động, ảnh/giá/tồn kho, giữ tồn theo đơn, điều kiện và giới hạn voucher; lưu giá tại thời điểm đặt. |
| 07 – Thanh toán và đối soát | VNPay Sandbox, IPN xác nhận thanh toán, Return hiển thị kết quả, QueryDr, hủy/tiếp tục đơn, quy trình hoàn tiền có xác nhận và audit. Xem giới hạn thực tế ở mục 12. |
| 08 – Vé điện tử | Barcode Code 128, mã vé chữ, chi tiết thanh toán, lịch sử vé, PDF Unicode, in vé, gửi PDF qua Gmail và kiểm vé một lần. |
| 09 – Quản trị và báo cáo | Dashboard PostgreSQL, quản lý phim/rạp/phòng/ghế/suất/đơn/giao dịch/bắp nước/voucher, email vé, audit và xuất Excel. |
| 10 – Nhân viên và phân quyền | Quầy STAFF, phạm vi rạp phụ trách, kiểm vé, tra đơn/giao món một lần, lịch sử, khóa tài khoản và quản lý quyền, script tạo ADMIN/STAFF. |
| 11 – PostgreSQL | Schema, migration, seed/import, sao lưu JSON trước import, transaction, truy vấn tham số hóa, khóa/index/constraint; giữ dữ liệu cũ. |
| 12 – Kiểm thử và bàn giao | Bộ test nghiệp vụ, PostgreSQL riêng/PGlite, bảo mật/phân quyền, cạnh tranh giữ ghế, thanh toán, PDF/Excel và script UI. Giữ nguyên nguồn test; không chạy test trong đợt đóng gói này. |

Có mã nguồn triển khai không đồng nghĩa đã xác minh mọi tích hợp thực tế. Không xem dữ liệu minh họa là lịch chiếu thật của rạp.

## 2. Chức năng theo vai trò

### CUSTOMER

- Đăng ký, xác minh email bằng OTP Gmail, đăng nhập, khôi phục/đổi mật khẩu và cập nhật hồ sơ.
- Khám phá phim, xem thông tin/lịch chiếu, đăng ký nhận thông báo mở bán trong tài khoản.
- Chọn ghế, giữ ghế, thêm/bỏ bắp nước, nhập/chọn voucher và xem báo giá từ máy chủ.
- Thanh toán Sandbox, xem trạng thái đơn, tiếp tục/hủy đơn chưa thanh toán theo điều kiện hiện có.
- Xem Vé của tôi, xuất trình barcode/mã vé, tải PDF, in và yêu cầu gửi vé qua Gmail.

### STAFF

- Đăng nhập vào quầy riêng; chỉ thao tác trong phạm vi rạp được giao.
- Nhập mã vé, dùng máy quét hoặc camera để đọc barcode; backend kiểm tra trạng thái, thời gian và chống sử dụng lại.
- Tra đơn, xem ghế/món và xác nhận giao bắp nước một lần.
- Lọc lịch chiếu theo ngày/phim/phòng và xem lịch sử kiểm vé của mình.

### ADMIN

- Dashboard doanh thu, vé, đơn, khách hàng, bắp nước, lấp đầy, phim bán chạy và đơn gần đây.
- Quản lý phim, rạp, phòng, sơ đồ ghế, suất chiếu, bắp nước/tồn kho và voucher.
- Xem đơn, giao dịch, kiểm vé, email outbox và nhật ký hoạt động.
- Quản lý khách hàng, nhân viên, trạng thái tài khoản, quyền và rạp phụ trách.
- Tạo/duyệt/đối soát yêu cầu hoàn tiền theo điều kiện bảo vệ hiện có; lọc báo cáo và xuất Excel.

## 3. Công nghệ và kiến trúc

- **Frontend:** HTML5, CSS3, JavaScript thuần; các trang/component dùng chung, SVG icon và responsive layout.
- **Backend:** Node.js ES modules, HTTP server tích hợp, API JSON dưới `/api`; không dùng bước build frontend.
- **Dữ liệu:** PostgreSQL, driver `pg`, SQL migration, JSONB cùng các cột quan hệ và constraint. Transaction/advisory lock bảo vệ thao tác nghiệp vụ giữa các tiến trình.
- **Tích hợp:** Nodemailer/Gmail SMTP, VNPay Sandbox, `bwip-js`/Code 128, PDFKit với font Unicode, `fflate` cho Excel, ZXing cho camera/máy quét.
- **Công cụ phát triển:** Node test runner, PGlite, Playwright, Prettier và các thư viện đọc kiểm tra ảnh/Excel.

```text
Trình duyệt (HTML/CSS/JavaScript)
    │ cookie phiên / API JSON
    ▼
Node HTTP server → kiểm soát truy cập → module nghiệp vụ → PostgreSQL
    │                                      │
    ├── VNPay Sandbox (thanh toán/đối soát)  └── outbox sau commit → Gmail + PDF
    └── tài nguyên tĩnh, barcode, PDF và Excel theo quyền truy cập
```

```text
CineVerse/
├── frontend/public/
│   ├── index.html, core.js, ui.js, navigation.js, bootstrap.js, style.css
│   ├── pages/                 # CUSTOMER, ADMIN, STAFF và CSS theo nhóm
│   └── assets/                # Ảnh bắp nước, poster dự phòng đang sử dụng
├── backend/
│   ├── .env.example           # Cấu hình mẫu an toàn để đưa vào Git
│   ├── .env                   # Cấu hình riêng của máy, không đưa vào Git
│   ├── scripts/               # Migration/import/seed, tạo tài khoản, chẩn đoán/test
│   ├── backups/               # Sao lưu riêng, không đưa vào Git
│   └── src/
│       ├── server.js, app.js, config.js, security.js, catalog.js
│       ├── database/          # 001-initial.sql, 002-operations.sql, store/seed
│       ├── features/          # auth, booking, payment, tickets, operations
│       └── *.test.js          # Các bài test chính thức; còn có test trong module
├── .gitignore
├── package.json
├── package-lock.json
└── README.md
```

`data.json` là nguồn dữ liệu cũ dùng khi chuyển đổi, không phải storage runtime PostgreSQL. File này và backup được giữ riêng trên máy; clone từ Git không mặc định có dữ liệu cá nhân hoặc bản sao lưu.

## 4. Môi trường cài đặt

Các lệnh bên dưới dành cho **Windows/PowerShell**, chạy từ thư mục gốc có `package.json`.

1. **Node.js:** cài bản **24 LTS** từ [trang tải Node.js](https://nodejs.org/en/download), chọn Windows Installer `.msi`, giữ npm và Add to PATH. Mã nguồn cần API `process.loadEnvFile` (Node 20.12 trở lên); ưu tiên 24 LTS để đồng bộ môi trường bàn giao. Mở terminal mới sau khi cài.
2. **PostgreSQL 17:** mở [trang tải PostgreSQL cho Windows](https://www.postgresql.org/download/windows/), theo liên kết bộ cài EDB và chọn phiên bản 17. Cài PostgreSQL Server, Command Line Tools và pgAdmin 4. Ghi nhớ mật khẩu tài khoản `postgres`, giữ cổng `5432` nếu máy chưa dùng cổng này. Stack Builder không bắt buộc cho CineVerse.
3. **pgAdmin 4:** dùng bản đi kèm PostgreSQL; nếu chưa có, cài từ [trang tải pgAdmin 4 Windows](https://www.pgadmin.org/download/pgadmin-4-windows/). Mật khẩu mở kho mật khẩu pgAdmin, nếu được yêu cầu, khác với mật khẩu tài khoản PostgreSQL.
4. Cài Git để clone repository; cần kết nối mạng tới Gmail SMTP và VNPay khi dùng các tích hợp tương ứng.
5. Có Chrome/Edge/Firefox hiện đại. Camera cần quyền truy cập và localhost hoặc HTTPS. PDF cần font Arial trên Windows hoặc một font TTF hỗ trợ tiếng Việt cấu hình qua `TICKET_FONT`.

Kiểm tra phiên bản công cụ, không kết nối hay thay đổi dữ liệu:

```powershell
node --version
npm.cmd --version
git --version
& 'C:\Program Files\PostgreSQL\17\bin\psql.exe' --version
```

Nếu không dùng đường dẫn đầy đủ cho `psql`/`pg_dump`, thêm `C:\Program Files\PostgreSQL\17\bin` vào PATH và mở terminal mới. Tên dịch vụ thường là `postgresql-x64-17`; kiểm tra dịch vụ PostgreSQL đã chạy trong Windows Services.

## 5. Cài đặt lần đầu trên máy mới

### 5.1. Clone và cài thư viện

Chọn thư mục cha chưa có bản dự án đích:

```powershell
git clone https://github.com/EdricPham12/CineVerse.git
cd CineVerse
npm.cmd install
```

`package.json` và `package-lock.json` được giữ đồng bộ. Không cần `npm init`, không cài lại framework và không chạy Go Live. Trên hệ điều hành khác có thể dùng `npm` thay cho `npm.cmd`.

### 5.2. Tạo role và database cineverse bằng pgAdmin 4

1. Mở server PostgreSQL local trong pgAdmin. Nếu chưa có, chọn **Register → Server**: Host `localhost`, Port `5432`, Maintenance database `postgres`, Username `postgres`, mật khẩu do bạn đặt khi cài PostgreSQL.
2. Mở Query Tool trên database `postgres`, bật Auto-commit. Thay mật khẩu mẫu bằng mật khẩu riêng, không lưu câu lệnh chứa mật khẩu thật vào repository.
3. Chạy **từng câu riêng biệt**, không đặt trong `BEGIN/COMMIT`:

```sql
CREATE ROLE cineverse WITH LOGIN PASSWORD 'YOUR_DATABASE_PASSWORD';
```

```sql
CREATE DATABASE cineverse OWNER cineverse;
```

4. Refresh danh sách database. Ứng dụng kết nối bằng role `cineverse`; không cần cấp SUPERUSER cho role này.

### 5.3. Tạo backend/.env

Chỉ sao chép khi file `.env` chưa tồn tại:

```powershell
if (!(Test-Path -LiteralPath 'backend/.env')) {
    Copy-Item -LiteralPath 'backend/.env.example' -Destination 'backend/.env'
}
```

Mở `backend/.env` trong editor và cấu hình:

| Biến | Ý nghĩa |
| --- | --- |
| `NODE_ENV` | `development` cho máy cá nhân. Chỉ dùng `production` với cấu hình HTTPS phù hợp. |
| `PORT` | Cổng HTTP, mặc định `3000`. |
| `PUBLIC_BASE_URL` | Origin thực của website; local là `http://localhost:3000`, không trộn với `127.0.0.1` khi sử dụng phiên. |
| `DATABASE_URL` | URL PostgreSQL trỏ tới database vừa tạo. |
| `APP_SECRET` | Chuỗi ngẫu nhiên riêng, cố định, tối thiểu 32 ký tự. Không dùng mật khẩu mẫu hoặc chia sẻ qua Git. |
| `GMAIL_USER` | Địa chỉ Gmail gửi thư của bạn. |
| `GMAIL_APP_PASSWORD` | App Password do Google cấp cho đúng tài khoản gửi; không phải mật khẩu đăng nhập Google. |
| `VNP_TMN_CODE`, `VNP_HASH_SECRET` | Cặp thông tin merchant **Sandbox** được VNPay cấp. |
| `VNP_PAYMENT_URL` | `https://sandbox.vnpayment.vn/paymentv2/vpcpay.html`. |
| `TICKET_FONT` | Tùy chọn: đường dẫn tuyệt đối tới font TTF Unicode nếu máy không có Arial/DejaVu Sans. |

Ví dụ **chỉ chứa placeholder**, phải thay trước khi chạy:

```dotenv
DATABASE_URL=postgresql://cineverse:YOUR_URL_ENCODED_PASSWORD@localhost:5432/cineverse
```

Mật khẩu trong URL phải được URL-encode nếu chứa ký tự đặc biệt, chẳng hạn `@` thành `%40`, `#` thành `%23`, `/` thành `%2F`. Không thêm dấu cách trong URL. Nếu dùng cổng PostgreSQL khác, thay `5432` tương ứng.

Với bản `.env` vừa sao chép và dòng `APP_SECRET=` còn trống, có thể sinh khóa trực tiếp vào file, **không in khóa ra terminal**:

```powershell
node --input-type=module -e "import fs from 'node:fs'; import crypto from 'node:crypto'; const p='backend/.env'; const lines=fs.readFileSync(p,'utf8').split(/\r?\n/); const i=lines.indexOf('APP_SECRET='); if(i<0) throw new Error('APP_SECRET khong trong; khong ghi de'); lines[i]='APP_SECRET='+crypto.randomBytes(48).toString('hex'); fs.writeFileSync(p,lines.join('\n'));"
```

Không chạy lệnh sinh khóa để thay khóa của một hệ thống đang có người dùng. Đổi `APP_SECRET` sẽ ảnh hưởng phiên đăng nhập và các OTP đang tồn tại. Sau khi sửa `.env`, khởi động lại server. Không bật `EMAIL_TEST_MODE` khi sử dụng website bình thường.

### 5.4. Cấu hình Gmail SMTP

Backend đang dùng `smtp.gmail.com`, cổng `587`, STARTTLS. Không cần tự thêm biến SMTP host/port vì mã hiện tại cấu hình trực tiếp các giá trị này.

1. Đăng nhập đúng Gmail dùng cho `GMAIL_USER` và bật xác minh hai bước.
2. Mở [App Passwords](https://myaccount.google.com/apppasswords), tạo mật khẩu ứng dụng cho CineVerse. [Hướng dẫn Google](https://support.google.com/accounts/answer/185833) giải thích điều kiện sử dụng App Password.
3. Điền mã 16 ký tự do Google cấp vào `GMAIL_APP_PASSWORD`; không tự đặt một mật khẩu 16 ký tự. Nếu sao chép có dấu cách phân nhóm, backend sẽ bỏ các khoảng trắng.
4. Giữ mã riêng trên máy. Sau khi đổi mật khẩu Google, App Password cũ có thể bị thu hồi và cần tạo lại.

OTP xác minh/khôi phục hết hạn sau 5 phút, gửi lại sau 60 giây và giới hạn 5 lần nhập sai. Nếu SMTP trả 535, kiểm tra đúng tài khoản/App Password. Nếu lỗi mạng, kiểm tra DNS, firewall và cổng 587. Gmail tiếp nhận thư không bảo đảm thư nằm ngay trong Inbox; kiểm tra cả Spam. Email vé dùng outbox và PDF đính kèm **chỉ barcode**, không có HTML preview chứa QR.

### 5.5. Cấu hình VNPay Sandbox

Dùng thông tin merchant Sandbox của nhóm trong `VNP_TMN_CODE` và `VNP_HASH_SECRET`; không chép khóa minh họa công khai vào bản triển khai. Runtime hiện chỉ cho phép cổng Sandbox, không phải tích hợp thanh toán production.

- Trang demo tham khảo theo đề bài: [VNPay Sandbox demo](https://sandbox.vnpayment.vn/apis/vnpay-demo/).
- Tài liệu tích hợp: [VNPay API](https://sandbox.vnpayment.vn/apis/docs/).
- Return URL: `PUBLIC_BASE_URL/api/payment/vnpay-return`.
- IPN URL: `PUBLIC_BASE_URL/api/payment/vnpay-ipn`.

Localhost không nhận được IPN từ Internet. Khi cần nhận IPN thật, dùng một địa chỉ HTTPS công khai chuyển tiếp đúng tới server, cập nhật `PUBLIC_BASE_URL`, khởi động lại và cấu hình URL với merchant VNPay. Không dùng riêng trang Return hoặc trạng thái ở trình duyệt để kết luận thanh toán thành công; backend chỉ xác nhận qua thông tin hợp lệ từ IPN/truy vấn.

### 5.6. Migration và dữ liệu ban đầu — chọn một nguồn

Chỉ thực hiện phần này với **database mới, trống**:

```powershell
npm.cmd run db:migrate
```

Lệnh áp dụng `001-initial.sql` và `002-operations.sql`, theo dõi phiên bản trong `schema_migrations` và bỏ qua migration đã áp dụng.

**Cách A — máy mới để trình diễn, không cần dữ liệu cũ:**

```powershell
npm.cmd run db:seed
```

Seed tạo danh mục/lịch minh họa và dữ liệu cấu hình ban đầu; không tạo sẵn mật khẩu ADMIN/STAFF hoặc dữ liệu khách hàng thật. Nếu mở dự án sau khi lịch minh họa đã qua, ADMIN cần tạo suất mới bằng giao diện; không chạy lại seed vào database đang sử dụng.

**Cách B — chuyển dữ liệu JSON cũ đã được bàn giao riêng:**

Đặt file được phép chuyển vào `data.json` ở thư mục gốc, hoặc đặt `DATA_FILE` trong `.env` trỏ tới file JSON riêng. Sau đó chạy:

```powershell
npm.cmd run db:import
```

Import sao lưu nguyên JSON vào `backend/backups/` trước khi chuyển trong transaction, đối chiếu số lượng người dùng/phim/suất/đơn và từ chối ghi đè database đã có dữ liệu. Không chạy cả seed rồi import. Không có `data.json` trên bản clone là bình thường vì dữ liệu thật không được đưa vào Git.

Nếu nhận bản sao lưu PostgreSQL `.dump`, việc khôi phục phải thực hiện riêng vào database mới bằng công cụ PostgreSQL/pgAdmin và kế hoạch bàn giao dữ liệu; không đưa `.dump` qua `db:import`, không phục hồi đè lên database đang sử dụng.

### 5.7. Tạo ADMIN và STAFF

Các script thực tế là `create-admin`, `create-staff`. Chúng đọc `.env`, ghi PostgreSQL, từ chối email đã tồn tại và không ghi đè tài khoản. Mật khẩu CLI cần **12–128 ký tự, gồm chữ và số hoặc ký hiệu**. Không dùng tài khoản/mật khẩu mẫu công khai làm tài khoản quản trị chung.

Tạo ADMIN bằng PowerShell, nhập mật khẩu ẩn:

```powershell
$adminInput = Read-Host 'Mat khau ADMIN' -AsSecureString
try {
    $env:ADMIN_PASSWORD = [Net.NetworkCredential]::new('', $adminInput).Password
    npm.cmd run create-admin -- admin@cineverse.local
} finally {
    Remove-Item Env:ADMIN_PASSWORD -ErrorAction SilentlyContinue
    $adminInput.Dispose()
}
```

Tạo STAFF:

```powershell
$staffInput = Read-Host 'Mat khau STAFF' -AsSecureString
try {
    $env:STAFF_PASSWORD = [Net.NetworkCredential]::new('', $staffInput).Password
    npm.cmd run create-staff -- staff@cineverse.local
} finally {
    Remove-Item Env:STAFF_PASSWORD -ErrorAction SilentlyContinue
    $staffInput.Dispose()
}
```

Địa chỉ `.local` ở trên là tên đăng nhập nội bộ ví dụ, không phải hộp thư nhận Gmail. Có thể thay bằng email riêng. STAFF mặc định phụ trách toàn hệ thống; có thể giới hạn rạp trong giao diện ADMIN hoặc qua biến `STAFF_CINEMA_IDS` chứa các ID rạp hợp lệ, cách nhau bằng dấu phẩy khi chạy script. Hai script này tạo tài khoản nội bộ đã xác minh email; không dùng để tạo CUSTOMER hoặc bỏ qua xác minh khách hàng.

### 5.8. Khởi chạy và đăng ký CUSTOMER

```powershell
npm.cmd start
```

Mở **http://localhost:3000**. Terminal phải tiếp tục chạy. Dừng server bằng `Ctrl+C`.

CUSTOMER chọn **Đăng ký**, nhập họ tên/số điện thoại/email thật/mật khẩu, đọc OTP Gmail và xác minh để tiếp tục đặt vé. ADMIN và STAFF đăng nhập qua cùng màn hình tài khoản rồi vào workspace theo vai trò. Không cấp quyền ADMIN/STAFF từ thao tác đăng ký công khai.

## 6. Chạy lại dự án đã có dữ liệu

Với workspace đã kết nối PostgreSQL, migration/import đã hoàn tất:

1. Giữ nguyên `backend/.env`, database, `data.json` và các backup.
2. Bật dịch vụ PostgreSQL. Không tạo lại database, không chép `.env.example` đè lên `.env`.
3. Chỉ cài thư viện khi vừa nhận source hoặc dependency thay đổi: `npm.cmd install`.
4. Chạy `npm.cmd start` và mở http://localhost:3000.

Không chạy lại seed/import để làm mới dữ liệu hoặc sửa lịch chiếu. Khi cập nhật mã nguồn có migration mới, cần sao lưu và đọc migration trước; runtime hiện kiểm tra/áp dụng các migration chưa có khi tạo store. Đợt đóng gói này không chạy server mới, migration, import hoặc reset dữ liệu.

## 7. Xử lý lỗi thường gặp

| Hiện tượng | Cách xử lý |
| --- | --- |
| `npm.ps1 cannot be loaded` | Dùng `npm.cmd`; không cần hạ chính sách thực thi PowerShell toàn máy. |
| `EADDRINUSE` / trùng cổng 3000 | Nếu server đang chạy trong terminal của bạn, dừng bằng `Ctrl+C`. Xác định tiến trình giữ cổng trước khi dừng; không tắt tất cả tiến trình Node. Có thể đổi `PORT` và `PUBLIC_BASE_URL` cùng lúc trong `.env`. |
| `ECONNREFUSED` PostgreSQL | Bật dịch vụ, kiểm tra host/cổng và database trong `DATABASE_URL`. |
| `password authentication failed` | Kiểm tra mật khẩu role PostgreSQL và URL-encoding; đây không phải mật khẩu pgAdmin Master Password. |
| `database does not exist` / role không tồn tại | Tạo đúng role/database trên server đang kết nối, kiểm tra tên trong URL. |
| `APP_SECRET` yếu hoặc thiếu | Thiết lập khóa ngẫu nhiên riêng tối thiểu 32 ký tự; không dùng placeholder. |
| OTP/email không gửi được | Kiểm tra Gmail/App Password, mạng/cổng 587 và thông báo lỗi; không bật chế độ test để vượt xác minh. |
| Suất chiếu không còn mở bán | Kiểm tra thời gian/mở bán và tạo lịch hợp lệ bằng ADMIN; không sửa trạng thái đơn hoặc reset dữ liệu. |
| PDF báo thiếu font | Đặt `TICKET_FONT` tới font TTF Unicode có trên máy và khởi động lại. |
| Ảnh phim hiện poster dự phòng | URL nguồn có thể thiếu/hỏng; ứng dụng giữ ảnh dự phòng và không tự bịa thông tin phim. |

Xem PID trên cổng 3000, **chỉ đọc**:

```powershell
Get-NetTCPConnection -LocalPort 3000 -State Listen | Select-Object LocalAddress, OwningProcess
```

Đối chiếu PID bằng Task Manager hoặc `Get-Process -Id <PID>`. Nếu đúng server do bạn quản lý và không còn terminal để `Ctrl+C`, có thể dừng đúng PID đó bằng Task Manager. Nếu dùng cổng khác, ví dụ `3001`, địa chỉ truy cập và `PUBLIC_BASE_URL` cũng phải đổi thành `http://localhost:3001`.

## 8. Bảo mật và dữ liệu khi bàn giao

- Chỉ commit mã nguồn, migration/schema, tài nguyên giao diện cần thiết, test, manifest/lockfile, `.env.example` an toàn và README.
- `.gitignore` loại `.env`, bản cấu hình `backend/env` cũ, khóa/chứng chỉ riêng, dữ liệu JSON runtime, backup/dump, PDF, uploads/exports, log/cache, ảnh test và dependency cài trên máy.
- Giữ `.env`, JSON và backup riêng trên máy bằng kênh bàn giao có quyền truy cập; không gửi mật khẩu trong README, commit, ảnh chụp hoặc log.
- `.gitignore` không gỡ được file đã theo dõi và không làm sạch lịch sử Git. Nếu một khóa/dữ liệu thật đã xuất hiện trong commit, phải thu hồi/thay khóa và thống nhất cách xử lý lịch sử trước khi push. Không tự force-push hoặc viết lại lịch sử.
- Nếu thay máy giữ dữ liệu cũ, phải có phương án sao lưu/khôi phục PostgreSQL, quản lý khóa và quyền truy cập; file seed không thay thế bản sao lưu khách hàng.

## 9. Các script và nguồn kiểm thử được giữ lại

| Lệnh / file | Mục đích |
| --- | --- |
| `npm.cmd start` | Chạy website/API. |
| `npm.cmd run db:migrate` | Áp dụng migration còn thiếu. |
| `npm.cmd run db:seed` | Seed vào database trống. |
| `npm.cmd run db:import` | Chuyển JSON vào database trống, có backup trước import. |
| `npm.cmd run create-admin -- <email>` | Tạo ADMIN bằng `ADMIN_PASSWORD`. |
| `npm.cmd run create-staff -- <email>` | Tạo STAFF bằng `STAFF_PASSWORD`. |
| `npm.cmd run format` | Format JS/CSS/HTML. |
| `npm.cmd test` / `npm.cmd run test:phase2` | Bộ test nghiệp vụ/database chính thức. |
| `npm.cmd run test:ui` / `npm.cmd run test:phase2:ui` | Các script UI hiện có. |
| `npm.cmd run test:otp:live` | Chẩn đoán OTP Gmail thật trên database kiểm thử riêng, có tương tác đọc mã. |
| `node backend/scripts/verify-ticket-mail-live.js <email-cua-ban>` | Chẩn đoán gửi PDF mô phỏng qua Gmail trên database riêng; chỉ chạy khi được phép gửi thư. |

Đây là mô tả các script có sẵn, **không phải hướng dẫn bắt buộc chạy test để cài đặt**. Đợt đóng gói không tạo, sửa hoặc chạy test. Các bài tích hợp PostgreSQL tạo database `cineverse_test_*` riêng; tài khoản điều khiển test cần quyền CREATEDB phù hợp, tách khỏi quyền runtime. Không trỏ test có ghi dữ liệu vào database khách hàng.

## 10. Tình trạng Git và repository

Repository gốc: [EdricPham12/CineVerse](https://github.com/EdricPham12/CineVerse).

Bản workspace được đóng gói hiện **không có `.git`**. Vì vậy chưa xác định được branch/remote local, quyền push, trạng thái đồng bộ hoặc file từng được theo dõi; chưa kiểm tra được lịch sử Git và chưa có commit/push bàn giao. Không tự `git init` để nối bản ZIP vào repository gốc.

Muốn đưa các thay đổi lên GitHub, người quản lý cần clone repository vào **thư mục khác**, đối chiếu branch/lịch sử/thay đổi của nhóm, rồi chuyển các file nguồn hợp lệ đã lọc dữ liệu nhạy cảm. Không chép `.env`, JSON khách hàng, backup, PDF hoặc `node_modules` sang danh sách commit. Chỉ commit/push trên branch hiện có sau khi kiểm tra quyền và giải quyết đồng bộ; không tạo branch mới, force-push hoặc ghi đè mã của thành viên khác.

## 11. Các file quan trọng được giữ nguyên

- `backend/.env` riêng của máy; `data.json` và toàn bộ `backend/backups/` phục vụ khôi phục.
- `backend/src/database/001-initial.sql`, `002-operations.sql`, store, seed và script migration/import.
- `backend/scripts/create-admin.js`, `create-staff.js`, `account-setup.js`.
- Bộ test chính thức và các script chẩn đoán tái sử dụng đang được package/README tham chiếu.
- Các module frontend/backend, ảnh bắp nước và poster dự phòng còn được tham chiếu.
- `package.json`, `package-lock.json`; không gỡ thư viện vẫn cần cho runtime hoặc test.

## 12. Giới hạn cần biết trước khi trình diễn hoặc triển khai

- **VNPay QueryDr Sandbox:** lần xác minh thực tế trước đây trả mã **99 / Unexpected error, không có chữ ký**. Chưa giải quyết hoặc xác minh lại lỗi này trong đợt đóng gói; không coi phản hồi đó là thanh toán/hoàn tiền thành công.
- **IPN public và hoàn tiền Sandbox thực tế chưa được xác minh đầy đủ.** Chữ ký/callback mô phỏng trong bộ test không thay thế một giao dịch Sandbox thực. Không thử hoàn đơn khách hàng để kiểm tra giao diện.
- **Camera/máy quét phần cứng tại rạp chưa được xác minh thực tế.** Vé hiển thị chỉ barcode/mã chữ; cơ chế bảo vệ kiểm vé vẫn do backend thực thi.
- **Nguồn test UI được giữ nguyên:** một số kỳ vọng cũ vẫn tham chiếu QR hoặc số lượng ảnh trước bản chỉ-barcode. Cần đồng bộ các kỳ vọng này trong một đợt kiểm thử được cho phép; không dùng kết quả PASS lịch sử để khẳng định bản UI cuối đã chạy lại thành công.
- Danh mục/lịch chiếu là dữ liệu minh họa, không đồng bộ lịch thật. Thông tin phim thiếu hiển thị “Chưa cập nhật”; thông báo mở bán nằm trong tài khoản, không phải chiến dịch email tự động.
- Rate limiting hiện nằm trong từng tiến trình Node; hệ thống chưa được bàn giao như một triển khai production đã kiểm định tải/đa máy. Thanh toán hiện giới hạn Sandbox.

**Chạy lại trên máy đã cấu hình:** `npm.cmd start` → **http://localhost:3000**.
