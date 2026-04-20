import urllib.request
import json
import time
import os
from datetime import datetime

data_file = 'data.js'

# 快取機制：如果檔案存在且在 6 小時內更新過，就不重新下載
if os.path.exists(data_file):
    mtime = os.path.getmtime(data_file)
    if (time.time() - mtime) < 6 * 3600:
        print("發現近期已下載過的資料，直接使用本地快取，跳過下載...")
        exit(0)

print("正在向台灣證券交易所 (TWSE) 取得全台 ETF 清單...")
twse_url = "https://openapi.twse.com.tw/v1/exchangeReport/STOCK_DAY_ALL"
req = urllib.request.Request(twse_url, headers={'User-Agent': 'Mozilla/5.0'})
try:
    with urllib.request.urlopen(req) as response:
        twse_data = json.loads(response.read().decode('utf-8'))
        etf_list = [item for item in twse_data if item['Code'].startswith('00')]
        print(f"成功取得 {len(etf_list)} 檔 ETF！")
except Exception as e:
    print(f"取得 ETF 清單失敗: {e}")
    exit(1)

data = {}
print("開始從 Yahoo Finance 下載歷史資料 (大約需要 3 分鐘，請耐心等候)...")

for i, etf_info in enumerate(etf_list):
    code = etf_info['Code']
    name = etf_info['Name']
    ticker = f"{code}.TW"
    
    # 顯示詳細進度
    print(f"[{i+1}/{len(etf_list)}] 正在下載 {ticker} ({name})...", end="\r")

    url = f"https://query1.finance.yahoo.com/v8/finance/chart/{ticker}?range=1y&interval=1d"
    req = urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'})
    
    max_retries = 2
    for attempt in range(max_retries):
        try:
            # 加上 timeout=5 秒，防止連線被 Yahoo 咬住而卡死
            with urllib.request.urlopen(req, timeout=5) as response:
                res_data = json.loads(response.read().decode('utf-8'))
                res_data['etf_name'] = name
                data[ticker] = res_data
            break # 成功則跳出重試迴圈
        except Exception as e:
            if attempt == max_retries - 1:
                pass # 忽略失敗的 ETF
            else:
                time.sleep(2) # 失敗後稍微等待再重試

    time.sleep(1) # 增加間隔至 1 秒，避免被 Yahoo 封鎖

print("\n\n下載結束！正在儲存資料...")

with open(data_file, 'w', encoding='utf-8') as f:
    f.write('const allData = ')
    json.dump(data, f, ensure_ascii=False)
    f.write(';')

print("資料下載完成！已儲存為 data.js")
