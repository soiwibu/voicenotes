# VoiceNotes – chuyển giọng nói thành chữ trên iPhone, Mac, Android

App web thuần HTML/CSS/JS. Whisper (transformers.js) chạy ngay trên máy, không server, không API key, âm thanh không rời khỏi iPhone.

## Chạy thử trên máy tính
```
python3 -m http.server 8000
```
Mở http://localhost:8000 (localhost được coi là an toàn nên service worker chạy được).

## Cài lên iPhone
iPhone không vào được `localhost` của máy tính, và app cần **https** (service worker, WebGPU, giữ màn hình sáng đều đòi https). Cách dễ nhất, miễn phí:
1. Đưa cả thư mục này lên một repo GitHub, bật **GitHub Pages** (Settings → Pages → Deploy from branch → main / root).
2. Trên iPhone, mở link `https://<tên>.github.io/<repo>/` bằng **Safari**.
3. Bấm nút Chia sẻ → **Thêm vào Màn hình chính**.
4. Mở app từ icon, **bật mạng lần đầu**, chọn một file ngắn để app tải mô hình (~100–150 MB). Từ lần sau chạy offline.

(Trên GitHub Pages chỉ có code app, file âm thanh và chữ của ông không bao giờ được gửi đi đâu.)

## Cài lên Mac
Cùng một app web, không cần tải gì thêm:
- **Safari** (macOS Sonoma 14 trở lên): mở https://soiwibu.github.io/voicenotes/ → menu **Tệp → Thêm vào Dock** (File → Add to Dock).
- **Chrome / Edge**: mở link → bấm nút **Cài app** trong app (hoặc biểu tượng cài trên thanh địa chỉ). Bản Chrome còn cho mở file âm thanh từ Finder bằng VoiceNotes (chuột phải → Mở bằng).
App mở trong cửa sổ riêng, có icon trên Dock, tự cập nhật giống iPhone. Trên Mac có thể **kéo thả** file (m4a, mp3, wav, mov…) vào cửa sổ để chép lời. Mac dùng GPU (WebGPU) nếu có cho nhanh; GPU lỗi thì tự chuyển sang chế độ thường và nhớ luôn cho lần sau.

## Cách dùng
- Bấm **Thu âm** để thu trực tiếp (cho phép micro lần đầu; giữ màn hình sáng, khóa màn hình sẽ ngừng thu), bấm **Dừng và chép lời** khi xong. Hoặc bấm **Chọn file** → chọn mp3/m4a/wav (từ app Tệp, Voice Memos đã lưu vào Tệp…).
- **Tự động** = app tự đoán ngôn ngữ một lần ở đoạn có tiếng đầu tiên rồi dùng cho cả bài. **Tiếng Việt** = ép tiếng Việt (nên chọn nếu file toàn tiếng Việt xen vài từ Anh).
- **Nhanh** = whisper-tiny, **Chuẩn** = whisper-base, **Chính xác** = whisper-small (mặc định, ~250 MB, chậm hơn ~3 lần). Nếu máy văng app lúc nạp mô hình, lần mở sau tự lùi xuống mô hình nhẹ hơn.
- Trên **Mac có GPU** (M1 trở lên), **Chính xác** dùng whisper-large-v3-turbo (~1,6 GB, chính xác hơn hẳn). Nạp lỗi thì tự dùng whisper-small; nếu trang bị văng lúc nạp thì lần sau tắt turbo luôn.
- Giữ màn hình sáng, để app ở phía trước tới khi xong. Chép được lưu theo từng đoạn 30 giây; nếu bị ngắt, mở bản đó và bấm **Tiếp tục chép**.
- Kết quả: bấm giờ để nghe lại đoạn đó, **Sao chép**, **Chia sẻ**, **Lưu .txt / .srt**.
- **Bản ghi trong máy** (màn hình chính): danh sách bản ghi kèm ngày giờ, thời lượng, dung lượng; tổng dung lượng app đang dùng. Mở một bản để nghe lại, xem chữ, **Đổi tên**, **Chép lại** (theo ngôn ngữ/chất lượng đang chọn; lỗi giữa chừng thì giữ bản chữ cũ), **Xóa**. Tất cả lưu trong IndexedDB của iPhone.

## Kỹ thuật
- `worker.js`: Whisper trong Web Worker; WebGPU nếu có (máy tính, Android), không thì WASM (q8). iPhone/iPad luôn dùng WASM cho nhẹ RAM. Tiến độ tải chỉ báo ~4 lần/giây để giao diện không giật. Cắt đoạn ~30s ở chỗ im lặng.
- `app.js`: giải mã âm thanh về mono 16 kHz (Web Audio), lưu bản ghi + file vào IndexedDB, Wake Lock.
- `sw.js`: code app lấy bản mới trên mạng trước (tự cập nhật), mất mạng thì dùng bản đã lưu; thư viện (jsDelivr) lưu cố định để offline. Mô hình do transformers.js tự cache.
- **Phát hành bản mới:** đổi số `V` trong `sw.js` (vd. `voicenotes-v2` → `voicenotes-v3`). App trên iPhone tự nhận và tự tải lại; nút **Kiểm tra cập nhật** ở màn hình chính để kiểm tra ngay.
- Thư viện nạp từ jsDelivr (`@huggingface/transformers@3.8.1`), mô hình từ Hugging Face `onnx-community/whisper-{tiny,base}` và `Xenova/whisper-small`.

## Android (APK)
Thư mục `android/` là app Android nhỏ bọc web app này: mở https://soiwibu.github.io/voicenotes/ trong WebView, nên luôn chạy bản web mới nhất, không cần cài lại. Phần Android chỉ lo quyền micro, chọn file, Chia sẻ, Sao chép và giữ màn hình sáng.
- Tải: https://github.com/soiwibu/voicenotes/releases/download/android/VoiceNotes.apk
- GitHub Actions (`.github/workflows/android.yml`) tự build lại APK khi `android/` đổi. Key ký cố định (`android/debug.keystore`) nên bản mới cài đè được, không mất dữ liệu.

## Mac (DMG)
Thư mục `mac/` là app Mac nhỏ bọc web app này (Swift + WKWebView): mở https://soiwibu.github.io/voicenotes/ trong cửa sổ riêng, nên luôn chạy bản web mới nhất, không cần cài lại. Phần Mac chỉ lo quyền micro, chọn file, hộp thoại Lưu file, đổi tên/xóa (prompt/confirm), Chia sẻ, Sao chép và giữ Mac không ngủ khi đang thu/chép. Kéo thả file vào cửa sổ vẫn dùng được. Chạy trên Apple silicon và Intel, macOS 12 trở lên.
- Tải: https://github.com/soiwibu/voicenotes/releases/download/mac/VoiceNotes.dmg
- Cài: mở file .dmg, kéo **VoiceNotes** vào **Applications**.
- **Lần đầu mở** (app chưa ký với Apple nên macOS chặn): trong Applications **chuột phải VoiceNotes → Mở → Mở**. Trên macOS 15 Sequoia trở lên cách này không còn hiện nút Mở: mở VoiceNotes một lần (bấm Xong), vào **Cài đặt hệ thống → Quyền riêng tư & Bảo mật**, kéo xuống bấm **Vẫn mở** (Open Anyway), nhập mật khẩu. Chỉ cần làm một lần.
- GitHub Actions (`.github/workflows/mac.yml`) tự build lại DMG trên máy macOS của GitHub khi `mac/` đổi. Build tay trên Mac: `./mac/build.sh`.
