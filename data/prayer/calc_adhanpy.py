from datetime import datetime
from zoneinfo import ZoneInfo
from adhanpy.PrayerTimes import PrayerTimes
from adhanpy.calculation.CalculationMethod import CalculationMethod as C
from adhanpy.calculation.CalculationParameters import CalculationParameters as P
from adhanpy.calculation.Madhab import Madhab
from adhanpy.calculation.PrayerAdjustments import PrayerAdjustments as A
tz=ZoneInfo("Asia/Seoul")
def mk(m):
    if m=='Turkey Diyanet (18/17 + -7/+5/+4/+7)':
        p=P(fajr_angle=18,isha_angle=17); p.method_adjustments=A(sunrise=-7,dhuhr=5,asr=4,maghrib=7); return p
    return P(method={'MWL 18/17':C.MUSLIM_WORLD_LEAGUE,'Egypt 19.5/17.5':C.EGYPTIAN,'Umm al-Qura 18.5/90min':C.UMM_AL_QURA,'ISNA 15/15':C.NORTH_AMERICA,'Singapore/JAKIM 20/18':C.SINGAPORE}[m])
ms=['MWL 18/17','Egypt 19.5/17.5','Umm al-Qura 18.5/90min','ISNA 15/15','Singapore/JAKIM 20/18','Turkey Diyanet (18/17 + -7/+5/+4/+7)']
pl={'Seoul Central Mosque 37.5326,126.9970':(37.5326,126.9970),'KMF table ref point 37.6,127.0':(37.6,127.0),'Busan Al-Fatah Mosque 35.2277,129.0915':(35.2277,129.0915)}
for n,c in pl.items():
  print(f"\n### {n}\n\n| Method | Asr | Fajr | Sunrise | Dhuhr | Asr | Maghrib | Isha |\n|---|---|---|---|---|---|---|---|")
  for m in ms:
    for mad in (Madhab.SHAFI,Madhab.HANAFI):
      p=mk(m); p.madhab=mad
      t=PrayerTimes(c,datetime(2026,10,20),calculation_parameters=p,time_zone=tz)
      f=lambda x:x.astimezone(tz).strftime('%H:%M')
      print(f"| {m} | {'Shafi' if mad==Madhab.SHAFI else 'Hanafi'} | "+" | ".join(f(getattr(t,k)) for k in ['fajr','sunrise','dhuhr','asr','maghrib','isha'])+" |")
