from rest_framework import serializers


class GeocodeQuerySerializer(serializers.Serializer):
    q = serializers.CharField(min_length=2, max_length=160, trim_whitespace=True)
    limit = serializers.IntegerField(min_value=1, max_value=8, required=False, default=5)
