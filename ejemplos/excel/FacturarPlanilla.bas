Const MODO_PRUEBA = True   ' con False, factura de verdad

Sub FacturarPlanilla()
  Dim clave, hoja, f, cuerpo, r, codigo, doc, enlace, aviso
  Set hoja = ActiveSheet
  If Not MODO_PRUEBA Then
    If MsgBox("Vas a hacer facturas de verdad con la hoja " & hoja.Name & ". ¿Seguimos?", vbYesNo) <> vbYes Then Exit Sub
  End If
  clave = Trim(InputBox("Clave de Facturel"))
  If clave = "" Then Exit Sub
  f = 2
  Do While hoja.Cells(f, 1).Value <> ""
    aviso = Problema(hoja, f)
    If hoja.Cells(f, 8).Value <> "" Then
      ' ya tiene factura: no se toca
    ElseIf aviso <> "" Then
      hoja.Cells(f, 7).Value = aviso
    Else
      doc = Documento(hoja, f)
      If doc = "CF" Then
        cuerpo = "{""consumidor_final"": true"
      ElseIf Len(doc) = 11 Then
        cuerpo = "{""cliente"": {""cuit"": " & Txt(doc) & ", ""nombre"": " & Txt(hoja.Cells(f, 3).Value) & "}"
      Else
        cuerpo = "{""cliente"": {""dni"": " & Txt(doc) & ", ""nombre"": " & Txt(hoja.Cells(f, 3).Value) & "}"
      End If
      cuerpo = cuerpo & ", ""precio_final"": true, ""items"": [{""descripcion"": " & Txt(hoja.Cells(f, 4).Value) & _
        ", ""cantidad"": " & Num(hoja.Cells(f, 5).Value) & _
        ", ""precio_unitario"": " & Num(hoja.Cells(f, 6).Value) & "}]"
      If MODO_PRUEBA Then cuerpo = cuerpo & ", ""simular"": true"
      cuerpo = cuerpo & "}"

      r = ""
      On Error Resume Next
      r = PedirFactura(clave, "planilla-" & hoja.Cells(f, 1).Value, cuerpo)
      On Error GoTo 0
      codigo = Left(r, 3)
      enlace = Dato(r, "ver_url")

      If r = "" Then
        hoja.Cells(f, 7).Value = "Sin respuesta: corré la macro otra vez"
      ElseIf codigo = "401" Then
        hoja.Cells(f, 7).Value = "La clave no sirve"
        Exit Sub
      ElseIf MODO_PRUEBA And codigo = "200" Then
        hoja.Cells(f, 7).Value = "Prueba: " & Dato(r, "tipo") & " por " & Dato(r, "total")
      ElseIf enlace <> "" Then
        hoja.Cells(f, 8).Value = enlace
        If Dato(r, "repetido") = "true" Then
          hoja.Cells(f, 7).Value = "REVISAR: ese número ya tenía factura. Abrí el enlace y fijate que sea esta venta"
        Else
          hoja.Cells(f, 7).Value = "Facturada"
        End If
      ElseIf codigo = "200" Or codigo = "201" Or codigo = "202" Then
        hoja.Cells(f, 7).Value = "Falta el CAE: corré la macro más tarde"
      Else
        hoja.Cells(f, 7).Value = codigo & " " & Dato(r, "mensaje")
      End If
      Application.Wait Now + TimeSerial(0, 0, 3)
    End If
    f = f + 1
  Loop
End Sub

' CUIT o DNI sin puntos ni guiones, o CF
Function Documento(hoja, f)
  Documento = UCase(Trim(Replace(Replace(CStr(hoja.Cells(f, 2).Value), "-", ""), ".", "")))
End Function

' Revisa la fila antes de mandarla
Function Problema(hoja, f)
  Dim k, v, doc, id
  Problema = ""
  id = CStr(hoja.Cells(f, 1).Value)
  For k = 1 To Len(id)
    If InStr("ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789._:-", UCase(Mid(id, k, 1))) = 0 Then Problema = "El número de venta solo lleva letras, números, punto y guion"
  Next
  If Len(id) > 49 Then Problema = "El número de venta es muy largo"
  doc = Documento(hoja, f)
  If doc <> "CF" And (Not IsNumeric(doc) Or Len(doc) < 7 Or Len(doc) > 11) Then Problema = "Falta el CUIT o DNI. Sin datos, poné CF"
  If Trim(hoja.Cells(f, 4).Value) = "" Then Problema = "Falta qué vendiste"
  For k = 5 To 6
    v = hoja.Cells(f, k).Value
    If VarType(v) = vbString Or Not IsNumeric(v) Then
      Problema = "La cantidad o el precio no es un número"
    ElseIf v <= 0 Then
      Problema = "Falta la cantidad o el precio"
    ElseIf Abs(v * 100 - Round(v * 100)) > 0.0001 Then
      Problema = "Usá hasta dos decimales"
    End If
  Next
  For k = 2 To f - 1
    If CStr(hoja.Cells(k, 1).Value) = CStr(hoja.Cells(f, 1).Value) Then Problema = "Número de venta repetido: poné otro"
  Next
End Function

Function PedirFactura(clave, idVenta, cuerpo)
  Dim h
  Set h = CreateObject("WinHttp.WinHttpRequest.5.1")
  h.SetTimeouts 10000, 10000, 30000, 100000
  h.Open "POST", "https://api.facturel.com.ar/v1/facturas", False
  h.SetRequestHeader "Authorization", "Bearer " & clave
  h.SetRequestHeader "Content-Type", "application/json"
  h.SetRequestHeader "Idempotency-Key", idVenta
  h.Send cuerpo
  PedirFactura = h.Status & "|" & h.ResponseText
End Function

' Texto listo para el pedido: comillas, tildes y eñes
Function Txt(s)
  Dim i, c, r
  For i = 1 To Len(s)
    c = AscW(Mid(s, i, 1)) And 65535
    If c = 34 Or c = 92 Or c < 32 Or c > 126 Then
      r = r & "\u" & Right("000" & Hex(c), 4)
    Else
      r = r & ChrW(c)
    End If
  Next
  Txt = """" & r & """"
End Function

' Importe con punto decimal. Recibe un número, nunca un texto.
' Redondea a dos decimales
Function Num(n)
  If VarType(n) = vbString Or IsEmpty(n) Or Not IsNumeric(n) Then
    Err.Raise 13, "Num", "El importe tiene que ser un número, no un texto"
  End If
  Num = Trim(Replace(CStr(Round(n, 2)), ",", "."))
End Function

' Lee un dato de la respuesta
Function Dato(respuesta, campo)
  Dim p, q
  Dato = ""
  p = InStr(respuesta, """" & campo & """:")
  If p = 0 Then Exit Function
  p = p + Len(campo) + 3
  Do While Mid(respuesta, p, 1) = " "
    p = p + 1
  Loop
  If Mid(respuesta, p, 1) = """" Then
    q = InStr(p + 1, respuesta, """")
    Dato = Replace(Mid(respuesta, p + 1, q - p - 1), "\/", "/")
  Else
    q = p
    Do While InStr(",}] ", Mid(respuesta, q, 1)) = 0
      q = q + 1
    Loop
    Dato = Mid(respuesta, p, q - p)
  End If
End Function
